import assert from "node:assert/strict";
import test from "node:test";
import { PAGE_BANNER_PLACEMENT_IDS } from "@hooma/contracts/page-banner";
import { createPageBannerApi } from "../packages/frontend/src/page-banner/api.ts";
import {
  detectPageBannerLocale,
  matchPageBannerLocale,
} from "../packages/frontend/src/page-banner/locale.ts";

const originalFetch = globalThis.fetch;

function body(placementId: string, locale: string) {
  const expiresAt = new Date(Date.now() + 300_000).toISOString();
  return {
    placementId,
    enabled: true,
    locale,
    slides: [
      {
        id: `slide-${locale}`,
        sortOrder: 0,
        isDecorative: true,
        altText: null,
        destination: null,
        variants: [
          {
            variant: "display",
            contentUrl: `https://media.test/${placementId}-${locale}.webp?sig=${expiresAt}`,
            expiresAt,
            contentType: "image/webp",
            widthPx: 1440,
            heightPx: 600,
          },
        ],
      },
    ],
  };
}

function requested(input: unknown) {
  const url = new URL(String(input));
  return { placementId: url.pathname.split("/").at(-1)!, locale: url.searchParams.get("locale") };
}

test("interim visitor language matches Telegram first, then the browser, else English", () => {
  assert.equal(matchPageBannerLocale(["it-IT"]), "it");
  assert.equal(matchPageBannerLocale(["pt"]), "pt-BR");
  assert.equal(matchPageBannerLocale(["pt_PT"]), "pt-BR");
  assert.equal(matchPageBannerLocale(["AR"]), "ar");
  assert.equal(matchPageBannerLocale(["nl-NL", "de-AT"]), "de");
  assert.equal(matchPageBannerLocale(["nl-NL", "ja"]), "en");
  assert.equal(matchPageBannerLocale([]), "en");
  assert.equal(
    detectPageBannerLocale({
      Telegram: { WebApp: { initDataUnsafe: { user: { language_code: "fr" } } } },
      navigator: { languages: ["es-ES"] },
    }),
    "fr",
  );
  assert.equal(detectPageBannerLocale({ navigator: { languages: ["es-ES"] } }), "es");
  assert.equal(detectPageBannerLocale(undefined), "en");
});

test("public reads are cached by placement and language and send only the visitor language", async () => {
  const calls: { placementId: string; locale: string | null }[] = [];
  globalThis.fetch = async (input) => {
    const call = requested(input);
    calls.push(call);
    return Response.json(body(call.placementId, call.locale ?? "none"));
  };
  try {
    const api = createPageBannerApi({ baseUrl: "http://api.test" }, {}, "it");
    const italian = await api.publicRead("PLAY_TOP");
    assert.equal(italian.locale, "it");
    api.setLocale("fr");
    assert.equal(api.peek("PLAY_TOP"), null, "a French visitor never sees the cached Italian read");
    const french = await api.publicRead("PLAY_TOP");
    assert.equal(french.locale, "fr");
    api.setLocale("it");
    assert.equal(api.peek("PLAY_TOP"), italian, "switching back reuses the Italian cache");
    await api.publicRead("PLAY_TOP");
    assert.deepEqual(calls, [
      { placementId: "PLAY_TOP", locale: "it" },
      { placementId: "PLAY_TOP", locale: "fr" },
    ]);
    // An Admin change drops every language of that placement.
    api.invalidate("PLAY_TOP");
    api.setLocale("fr");
    assert.equal(api.peek("PLAY_TOP"), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a late response for a language the visitor left never becomes the current read", async () => {
  let releaseFrench!: () => void;
  const frenchGate = new Promise<void>((resolve) => (releaseFrench = resolve));
  globalThis.fetch = async (input) => {
    const call = requested(input);
    if (call.locale === "fr") await frenchGate;
    return Response.json(body(call.placementId, call.locale ?? "none"));
  };
  try {
    const api = createPageBannerApi({ baseUrl: "http://api.test" }, {}, "fr");
    const lateFrench = api.publicRead("HOME_TOP");
    api.setLocale("it");
    const italian = await api.publicRead("HOME_TOP");
    releaseFrench();
    await lateFrench;
    assert.equal(api.peek("HOME_TOP"), italian);
    assert.equal(api.peek("HOME_TOP")?.locale, "it");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("session warm-up reads every placement once in the visitor language and no other", async () => {
  const calls: { placementId: string; locale: string | null }[] = [];
  globalThis.fetch = async (input) => {
    const call = requested(input);
    calls.push(call);
    return Response.json(body(call.placementId, call.locale ?? "none"));
  };
  try {
    const api = createPageBannerApi({ baseUrl: "http://api.test" }, {}, "it");
    await api.publicRead("PLAY_TOP");
    api.beginActive("PLAY_TOP").settle();
    await api.prepareSession();
    assert.equal(calls.length, 12);
    assert.equal(new Set(calls.map((call) => call.placementId)).size, 12);
    assert.deepEqual(new Set(calls.map((call) => call.locale)), new Set(["it"]));
    // Reading them all must not push the first page's banner out again.
    for (const placementId of PAGE_BANNER_PLACEMENT_IDS) assert.ok(api.peek(placementId));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
