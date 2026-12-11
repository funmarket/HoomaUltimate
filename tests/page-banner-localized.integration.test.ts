import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { pageBannerHttpFixture } from "./helpers/page-banner-http.ts";

// Real HTTP, auth, service, repository and PostgreSQL; only object bytes are in memory.
test("localized PageBanner artwork stays private until published; reads fall back to English, then today's artwork", async () => {
  const f = await pageBannerHttpFixture();
  const admin = `${f.origin}/api/v1/admin/banners/HOME_TOP`;
  async function uploadLocalized(locale: string, color: string) {
    const image = await sharp({
      create: { width: 1440, height: 600, channels: 3, background: color },
    })
      .png()
      .toBuffer();
    const response = await fetch(
      `${admin}/slides/upload?enabled=true&isDecorative=false&altText=${locale}+banner&locale=${locale}`,
      {
        method: "POST",
        headers: { ...f.headers, "content-type": "image/png" },
        body: new Uint8Array(image),
      },
    );
    assert.equal(response.status, 201, await response.clone().text());
    return response.json() as Promise<{
      id: string;
      mediaId: string;
      locale: string;
      enabled: boolean;
    }>;
  }
  async function publicRead(locale?: string) {
    const response = await fetch(
      `${f.origin}/api/public/v1/banners/HOME_TOP${locale ? `?locale=${locale}` : ""}`,
      { headers: { "X-Hooma-PageBanner-Delivery": "immutable" } },
    );
    assert.equal(response.status, 200);
    return response.json() as Promise<{
      enabled: boolean;
      locale: string | null;
      slides: { id: string; artworkVersion: string }[];
    }>;
  }
  const artwork = (mediaId: string) =>
    `${f.origin}/api/public/v1/banners/HOME_TOP/artwork/${mediaId}/display.webp`;
  async function send(path: string, method: string, body: unknown, headers = f.headers) {
    return fetch(`${admin}${path}`, { method, headers, body: JSON.stringify(body) });
  }
  try {
    // Current artwork is live, as today.
    const current = await f.upload("#204060");
    const before = await publicRead();
    assert.deepEqual(
      before.slides.map((s) => s.id),
      [current.id],
    );
    assert.equal(before.locale, null);
    const currentRows = await f.db.pageBannerSlide.findMany({
      where: { placementId: "HOME_TOP" },
      include: { variants: true },
    });

    // Italian upload is saved private even when the request asks for enabled.
    const italian = await uploadLocalized("it", "#2a7a3a");
    assert.equal(italian.locale, "it");
    assert.equal(italian.enabled, false);
    for (const locale of [undefined, "it", "en"])
      assert.deepEqual(await publicRead(locale), before);
    assert.equal((await fetch(artwork(italian.mediaId))).status, 404);

    // Admin preview streams the private bytes; members and anonymous callers get nothing.
    const preview = `/preview/${italian.mediaId}/display.webp`;
    const adminPreview = await fetch(`${admin}${preview}`, { headers: f.headers });
    assert.equal(adminPreview.status, 200);
    assert.equal(adminPreview.headers.get("cache-control"), "private, no-store");
    assert((await adminPreview.arrayBuffer()).byteLength > 0);
    assert.equal((await fetch(`${admin}${preview}`, { headers: f.nonAdminHeaders })).status, 403);
    assert.equal((await fetch(`${admin}${preview}`)).status, 401);

    // Saving never changes the placement switch: an Off placement stays Off.
    await f.enabled(false);
    await uploadLocalized("fr", "#7a2a2a");
    const off = await f.db.pageBannerPlacement.findUniqueOrThrow({ where: { id: "HOME_TOP" } });
    assert.equal(off.enabled, false);
    await f.enabled(true);

    // Publishing Italian is the only step: Italian visitors see it at once. Everyone else
    // keeps today's artwork, which stands in as English until English is published.
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "it", published: true }, f.nonAdminHeaders))
        .status,
      403,
    );
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "it", published: true })).status,
      200,
    );
    const it = await publicRead("it");
    assert.equal(it.locale, "it");
    assert.deepEqual(
      it.slides.map((s) => s.id),
      [italian.id],
    );
    for (const locale of [undefined, "en", "de", "fr", "xx"])
      assert.deepEqual(await publicRead(locale), before, `${locale} keeps today's artwork`);
    assert.equal((await fetch(artwork(italian.mediaId))).status, 200);
    assert.equal((await fetch(artwork(current.mediaId))).status, 200);

    // A published English set replaces today's artwork as the fallback for every other language
    // and for older clients without ?locale. A draft never leaks into a fallback.
    const english = await uploadLocalized("en", "#30307a");
    assert.deepEqual(await publicRead("de"), before, "a private English draft changes nothing");
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "en", published: true })).status,
      200,
    );
    for (const locale of [undefined, "en", "de", "fr", "xx"]) {
      const read = await publicRead(locale);
      assert.equal(read.locale, "en", `${locale} falls back to published English`);
      assert.deepEqual(
        read.slides.map((s) => s.id),
        [english.id],
      );
    }
    assert.equal((await publicRead("it")).locale, "it");

    // Live language artwork cannot be replaced in place.
    const replace = await fetch(`${admin}/slides/${italian.id}/upload?isDecorative=true`, {
      method: "POST",
      headers: { ...f.headers, "content-type": "image/png" },
      body: new Uint8Array(
        await sharp({ create: { width: 1440, height: 600, channels: 3, background: "#000" } })
          .png()
          .toBuffer(),
      ),
    });
    assert.equal(replace.status, 409);

    // Unpublishing Italian sends Italian visitors to English; unpublishing English restores
    // today's untouched artwork for everyone.
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "it", published: false })).status,
      200,
    );
    assert.equal((await publicRead("it")).locale, "en");
    assert.equal((await fetch(artwork(italian.mediaId))).status, 404);
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "en", published: false })).status,
      200,
    );
    assert.deepEqual(await publicRead("it"), before);
    assert.deepEqual(
      await f.db.pageBannerSlide.findMany({
        where: { placementId: "HOME_TOP", locale: null },
        include: { variants: true },
      }),
      currentRows,
    );

    // A placement that is Off serves nothing in any language.
    await send("/sets/publish", "POST", { locale: "it", published: true });
    await f.enabled(false);
    for (const locale of ["it", "en", undefined]) {
      const read = await publicRead(locale);
      assert.equal(read.enabled, false);
      assert.deepEqual(read.slides, []);
    }
  } finally {
    await f.close();
  }
});

test("live Italian artwork is replaced only when its staged replacement is published", async () => {
  const f = await pageBannerHttpFixture();
  const admin = `${f.origin}/api/v1/admin/banners/HOME_TOP`;
  async function uploadLocalized(locale: string, color: string) {
    const image = await sharp({
      create: { width: 1440, height: 600, channels: 3, background: color },
    })
      .png()
      .toBuffer();
    const response = await fetch(
      `${admin}/slides/upload?enabled=true&isDecorative=false&altText=${locale}+banner&locale=${locale}`,
      {
        method: "POST",
        headers: { ...f.headers, "content-type": "image/png" },
        body: new Uint8Array(image),
      },
    );
    assert.equal(response.status, 201, await response.clone().text());
    return response.json() as Promise<{
      id: string;
      mediaId: string;
      locale: string;
      enabled: boolean;
    }>;
  }
  async function publicRead(locale?: string) {
    const response = await fetch(
      `${f.origin}/api/public/v1/banners/HOME_TOP${locale ? `?locale=${locale}` : ""}`,
      { headers: { "X-Hooma-PageBanner-Delivery": "immutable" } },
    );
    assert.equal(response.status, 200);
    return response.json() as Promise<{
      enabled: boolean;
      locale: string | null;
      slides: { id: string; artworkVersion: string }[];
    }>;
  }
  const artwork = (mediaId: string) =>
    `${f.origin}/api/public/v1/banners/HOME_TOP/artwork/${mediaId}/display.webp`;
  async function send(path: string, method: string, body: unknown, headers = f.headers) {
    return fetch(`${admin}${path}`, { method, headers, body: JSON.stringify(body) });
  }
  try {
    await f.upload("#204060"); // Today's artwork, placement On.
    const original = await uploadLocalized("it", "#2a7a3a");
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "it", published: true })).status,
      200,
    );
    const live = await publicRead("it");
    assert.deepEqual(
      live.slides.map((s) => s.id),
      [original.id],
    );

    // Stage the replacement: private, previewable, and the original stays live untouched.
    const replacement = await uploadLocalized("it", "#d08a1a");
    assert.equal(replacement.enabled, false);
    assert.deepEqual(await publicRead("it"), live);
    assert.equal((await fetch(artwork(replacement.mediaId))).status, 404);
    assert.equal((await fetch(artwork(original.mediaId))).status, 200);
    const preview = await fetch(`${admin}/preview/${replacement.mediaId}/display.webp`, {
      headers: f.headers,
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get("cache-control"), "private, no-store");

    // Live slides are read-only, and Unpublish never merges with a pending draft.
    assert.equal(
      (
        await send(`/slides/${original.id}`, "PATCH", {
          isDecorative: true,
          altText: null,
          destination: null,
        })
      ).status,
      409,
    );
    const refused = await send("/sets/publish", "POST", { locale: "it", published: false });
    assert.equal(refused.status, 409);
    assert.equal((await refused.json()).error.code, "PAGE_BANNER_DRAFT_PENDING");
    assert.deepEqual(await publicRead("it"), live, "a refused change leaves the original live");

    // One Publish: the replacement goes live and the original is retired through cleanup.
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "it", published: true })).status,
      200,
    );
    const replaced = await publicRead("it");
    assert.equal(replaced.locale, "it");
    assert.deepEqual(
      replaced.slides.map((s) => s.id),
      [replacement.id],
    );
    assert.equal((await fetch(artwork(replacement.mediaId))).status, 200);
    assert.equal((await fetch(artwork(original.mediaId))).status, 404);
    assert.equal(
      await f.db.pageBannerSlide.count({ where: { id: original.id } }),
      0,
      "the retired slide row is gone",
    );
    assert.ok(
      await f.db.outboxEvent.findUnique({
        where: { id: `page-banner-cleanup:${original.mediaId}` },
      }),
      "the retired artwork is queued for reference-safe cleanup",
    );
    const placement = await f.db.pageBannerPlacement.findUniqueOrThrow({
      where: { id: "HOME_TOP" },
    });
    assert.equal(placement.enabled, true);

    // Unpublish still takes the language down deliberately: Italian visitors fall back.
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "it", published: false })).status,
      200,
    );
    assert.equal((await publicRead("it")).locale, null, "back to today's artwork");
  } finally {
    await f.close();
  }
});
