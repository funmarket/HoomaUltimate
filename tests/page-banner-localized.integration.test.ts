import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { pageBannerHttpFixture } from "./helpers/page-banner-http.ts";

// Real HTTP, auth, service, repository and PostgreSQL; only object bytes are in memory.
test("localized PageBanner artwork stays private until its set is published and the placement is switched", async () => {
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

    // Publishing Italian alone changes nothing public while the placement serves current artwork,
    // and language banners cannot be switched on without a published English set.
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "it", published: true })).status,
      200,
    );
    assert.deepEqual(await publicRead("it"), before);
    const noEnglish = await send("/language-banners", "PATCH", { languageBanners: true });
    assert.equal(noEnglish.status, 409);
    assert.equal((await noEnglish.json()).error.code, "PAGE_BANNER_ENGLISH_REQUIRED");
    assert.equal(
      (await send("/language-banners", "PATCH", { languageBanners: true }, f.nonAdminHeaders))
        .status,
      403,
    );

    const english = await uploadLocalized("en", "#30307a");
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "en", published: true })).status,
      200,
    );
    assert.equal((await send("/language-banners", "PATCH", { languageBanners: true })).status, 200);

    // One set per request: requested language, else published English, never current artwork.
    const it = await publicRead("it");
    assert.equal(it.locale, "it");
    assert.deepEqual(
      it.slides.map((s) => s.id),
      [italian.id],
    );
    const de = await publicRead("de");
    assert.equal(de.locale, "en");
    assert.deepEqual(
      de.slides.map((s) => s.id),
      [english.id],
    );
    assert.equal((await publicRead("fr")).locale, "en", "unpublished French falls back to English");
    assert.equal((await publicRead()).locale, "en", "older clients without ?locale get English");
    assert.equal((await publicRead("xx")).locale, "en");
    assert.equal((await fetch(artwork(italian.mediaId))).status, 200);
    assert.equal((await fetch(artwork(current.mediaId))).status, 404);

    // Live language artwork cannot be replaced in place, and English cannot be withdrawn.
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
    assert.equal(
      (await send("/sets/publish", "POST", { locale: "en", published: false })).status,
      409,
    );

    // Switching back restores the untouched current artwork.
    assert.equal(
      (await send("/language-banners", "PATCH", { languageBanners: false })).status,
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
  } finally {
    await f.close();
  }
});
