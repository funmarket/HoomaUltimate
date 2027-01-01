import assert from "node:assert/strict";
import test from "node:test";
import { INTERFACE_LANGUAGES as CONTRACT_LANGUAGES } from "../packages/contracts/src/interface-language.ts";
import { PAGE_BANNER_LOCALES } from "../packages/contracts/src/page-banner.ts";
import {
  INTERFACE_LANGUAGES,
  INTERFACE_LANGUAGE_DETAILS,
  detectInterfaceLanguage,
  matchInterfaceLanguage,
} from "../packages/ui/src/i18n/languages.ts";
import { UNTRANSLATED_NAMES } from "../packages/ui/src/i18n/coverage.ts";

type Catalog = { readonly [key: string]: string | Catalog };

function flatten(catalog: Catalog, prefix = ""): Map<string, string> {
  const lines = new Map<string, string>();
  for (const [key, value] of Object.entries(catalog)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") lines.set(path, value);
    else for (const [inner, text] of flatten(value, path)) lines.set(inner, text);
  }
  return lines;
}

async function catalog(language: string, namespace: string): Promise<Map<string, string>> {
  const module = (await import(`../packages/ui/src/i18n/catalogs/${language}/${namespace}.ts`)) as {
    default: Catalog;
  };
  return flatten(module.default);
}

test("one language list: the UI module, the account contract and PageBanner agree", () => {
  assert.deepEqual([...INTERFACE_LANGUAGES], [...CONTRACT_LANGUAGES]);
  assert.deepEqual([...INTERFACE_LANGUAGES], [...PAGE_BANNER_LOCALES]);
  assert.deepEqual(
    INTERFACE_LANGUAGE_DETAILS.map((language) => language.id),
    [...INTERFACE_LANGUAGES],
  );
  assert.deepEqual(
    INTERFACE_LANGUAGE_DETAILS.filter((language) => language.textDirection === "rtl").map(
      (language) => language.id,
    ),
    ["ar"],
  );
});

test("hints match Telegram first, then the browser, else English", () => {
  assert.equal(matchInterfaceLanguage(["pt-PT"]), "pt-BR");
  assert.equal(matchInterfaceLanguage(["nl", "de-CH"]), "de");
  assert.equal(matchInterfaceLanguage(["ja"]), "en");
  assert.equal(
    detectInterfaceLanguage({
      Telegram: { WebApp: { initDataUnsafe: { user: { language_code: "ar" } } } },
      navigator: { languages: ["fr-FR"] },
    }),
    "ar",
  );
});

for (const namespace of ["common", "home"]) {
  test(`every language carries every ${namespace} line, non-empty, with BOSS's names untouched`, async () => {
    const english = await catalog("en", namespace);
    for (const language of INTERFACE_LANGUAGES) {
      const lines = await catalog(language, namespace);
      assert.deepEqual([...lines.keys()].sort(), [...english.keys()].sort(), language);
      for (const [key, source] of english) {
        const text = lines.get(key)!;
        assert.ok(text.trim(), `${language} ${namespace}:${key} is empty`);
        for (const name of UNTRANSLATED_NAMES) {
          // Longer names are listed first, so "HOOMA NOW" is checked before "HOOMA".
          const count = (value: string) => value.split(name).length - 1;
          if (count(source) > 0) {
            // The owner's Arabic menu puts the Teams brand once in the title, not the subtitle.
            if (
              language === "ar" &&
              namespace === "common" &&
              key === "account.items.coachControlRoom" &&
              name === "Teams"
            ) {
              assert.equal(lines.get("account.items.coachControlRoomTitle"), "لوحة المدرّبTeams");
              assert.equal(text, "إدارة فرقك");
              continue;
            }
            // The owner explicitly localized Whistle in this Arabic menu title.
            if (
              language === "ar" &&
              namespace === "common" &&
              key === "account.items.whistleBoardTitle" &&
              name === "Whistle"
            ) {
              assert.equal(text, "لوحة صفارة");
              continue;
            }
            assert.ok(
              count(text) >= count(source),
              `${language} ${namespace}:${key} must keep "${name}" as written`,
            );
          }
        }
      }
    }
  });
}

test("English from the light runtime is exactly what the engine renders, so the two never drift", async () => {
  const runtime = await import("../packages/ui/src/i18n/instance.ts");
  const engine = await import("../packages/ui/src/i18n/engine.ts");
  assert.equal(runtime.currentInterfaceLanguage(), "en");
  for (const namespace of ["common", "home"] as const) {
    for (const key of (await catalog("en", namespace)).keys()) {
      const english = (await catalog("en", namespace)).get(key)!;
      assert.equal(runtime.translate(namespace, key), english, key);
      assert.equal(engine.translate(namespace, key, { defaultValue: english }, "fr"), english, key);
    }
  }
  assert.equal(
    runtime.translate("home", "gateways.missing", { defaultValue: "Fallback" }),
    "Fallback",
  );
});

test("Arabic paragraph direction follows the requested language, not the engine's last attempt", async () => {
  const engine = await import("../packages/ui/src/i18n/engine.ts");
  await engine.activate("ar", ["common"]);
  await engine.activate("de", ["common"]); // an independent bundle is now also cached
  const line = { defaultValue: "HOOMA مرحبا" };
  assert.ok(engine.translate("common", "arabic.direction.probe", line, "ar").startsWith("‏"));
  assert.equal(engine.translate("common", "arabic.direction.probe", line, "de"), line.defaultValue);
});

test("activating an off-Home route does not fetch the Home catalog", async () => {
  const engine = await import("../packages/ui/src/i18n/engine.ts");
  await engine.activate("it", ["common"]);
  assert.equal(
    engine.translate("home", "hero.title", { defaultValue: "English fallback" }, "it"),
    engine.translate("home", "hero.title", { defaultValue: "English fallback" }, "en"),
  );
  await engine.activate("it", ["common", "home"]);
  assert.notEqual(
    engine.translate("home", "hero.title", { defaultValue: "English fallback" }, "it"),
    engine.translate("home", "hero.title", { defaultValue: "English fallback" }, "en"),
  );
});

test("Play has all seven catalogs and preserves named interpolation values", async () => {
  const base = await catalog("en", "play");
  const variables = (line: string) => (line.match(/\{\{\w+\}\}/g) ?? []).sort();
  for (const language of INTERFACE_LANGUAGES) {
    const localized = await catalog(language, "play");
    assert.deepEqual([...localized.keys()].sort(), [...base.keys()].sort(), language);
    for (const [key, english] of base) {
      const text = localized.get(key)!;
      assert.ok(text.trim(), `${language}:${key}`);
      assert.deepEqual(variables(text), variables(english), `${language}:${key}`);
    }
  }
});

test("Watch viewer has all seven catalogs without loading other product namespaces", async () => {
  const base = await catalog("en", "watch");
  const variables = (line: string) => (line.match(/\{\{\w+\}\}/g) ?? []).sort();
  for (const language of INTERFACE_LANGUAGES) {
    const localized = await catalog(language, "watch");
    assert.deepEqual([...localized.keys()].sort(), [...base.keys()].sort(), language);
    for (const [key, line] of localized) {
      assert.ok(line.trim(), `${language}:${key}`);
      assert.deepEqual(variables(line), variables(base.get(key)!), `${language}:${key}`);
    }
  }
  const runtime = await import("../packages/ui/src/i18n/instance.ts");
  await runtime.setInterfaceProduct("watch");
  assert.equal(runtime.translate("watch", "match"), "Match");
  await runtime.changeInterfaceLanguage("ar", { explicit: false });
  assert.equal(runtime.translate("watch", "match"), "مباريات");
  assert.equal(runtime.translate("watch", "emptyCultural"), "لا توجد فعاليات ثقافية بعد.");
  assert.equal(runtime.translate("watch", "join"), "أنا جاي");
  assert.equal(
    runtime.translate("watch", "openTicket", { event: "Derby", date: "20/12", time: "20:00" }),
    "افتح Derby، 20/12 الساعة 20:00",
  );
  await runtime.setInterfaceProduct("home");
  await runtime.changeInterfaceLanguage("en", { explicit: false });
});

test("Watch catalog preparation does not activate Play or Home for a fresh locale", async () => {
  const engine = await import("../packages/ui/src/i18n/engine.ts");
  const { requiredInterfaceNamespaces } = await import("../packages/ui/src/i18n/namespaces.ts");
  const fallback = { defaultValue: "fallback" };
  await engine.activate("pt-BR", requiredInterfaceNamespaces("watch"));
  assert.equal(engine.translate("watch", "match", fallback, "pt-BR"), "Jogos");
  assert.equal(engine.translate("play", "createMatch", fallback, "pt-BR"), "fallback");
  assert.equal(engine.translate("home", "hero.title", fallback, "pt-BR"), "fallback");
});

test("Teams catalogs preserve join vs. cancel copy and load independently", async () => {
  const base = await catalog("en", "teams");
  const variables = (line: string) => (line.match(/\{\{\w+\}\}/g) ?? []).sort();
  for (const language of INTERFACE_LANGUAGES) {
    const localized = await catalog(language, "teams");
    assert.deepEqual([...localized.keys()].sort(), [...base.keys()].sort(), language);
    assert.notEqual(localized.get("joinRequest"), localized.get("cancelRequest"));
    for (const [key, english] of base) {
      const text = localized.get(key)!;
      assert.ok(text.trim(), `${language}:${key}`);
      assert.deepEqual(variables(text), variables(english), `${language}:${key}`);
    }
  }
  const engine = await import("../packages/ui/src/i18n/engine.ts");
  const { requiredInterfaceNamespaces } = await import("../packages/ui/src/i18n/namespaces.ts");
  await engine.activate("de", requiredInterfaceNamespaces("teams"));
  const fallback = { defaultValue: "fallback" };
  assert.equal(engine.translate("teams", "joinRequest", fallback, "de"), "Beitritt anfragen");
  assert.equal(engine.translate("watch", "match", fallback, "de"), "fallback");
  assert.equal(engine.translate("play", "createMatch", fallback, "de"), "fallback");
  assert.equal(engine.translate("home", "hero.title", fallback, "de"), "fallback");
});

test("Public Pitch catalogs preserve quote values and lazy product isolation", async () => {
  const base = await catalog("en", "pitch");
  const variables = (line: string) => (line.match(/\{\{\w+\}\}/g) ?? []).sort();
  for (const language of INTERFACE_LANGUAGES) {
    const localized = await catalog(language, "pitch");
    assert.deepEqual([...localized.keys()].sort(), [...base.keys()].sort(), language);
    const groups = ["available", "reserved", "unavailable"].map((key) => localized.get(key));
    assert.equal(new Set(groups).size, 3, language);
    for (const [key, english] of base) {
      const text = localized.get(key)!;
      assert.ok(text.trim(), `${language}:${key}`);
      assert.deepEqual(variables(text), variables(english), `${language}:${key}`);
    }
  }
  const engine = await import("../packages/ui/src/i18n/engine.ts");
  const { requiredInterfaceNamespaces } = await import("../packages/ui/src/i18n/namespaces.ts");
  await engine.activate("de", requiredInterfaceNamespaces("pitch"));
  const fallback = { defaultValue: "fallback" };
  assert.equal(engine.translate("pitch", "reserved", fallback, "de"), "Gebucht");
  assert.equal(engine.translate("watch", "match", fallback, "de"), "fallback");
  assert.equal(engine.translate("play", "createMatch", fallback, "de"), "fallback");
  assert.equal(engine.translate("home", "hero.title", fallback, "de"), "fallback");
});

test("Ride discovery catalogs preserve payment variables and product isolation", async () => {
  const base = await catalog("en", "ride");
  const variables = (line: string) => (line.match(/\{\{\w+\}\}/g) ?? []).sort();
  for (const language of INTERFACE_LANGUAGES) {
    const localized = await catalog(language, "ride");
    assert.deepEqual([...localized.keys()].sort(), [...base.keys()].sort(), language);
    for (const [key, english] of base) {
      const text = localized.get(key)!;
      assert.ok(text.trim(), `${language}:${key}`);
      assert.deepEqual(variables(text), variables(english), `${language}:${key}`);
    }
    assert.notEqual(localized.get("perSeat"), localized.get("total"), language);
  }
  const engine = await import("../packages/ui/src/i18n/engine.ts");
  const { requiredInterfaceNamespaces } = await import("../packages/ui/src/i18n/namespaces.ts");
  await engine.activate("fr", requiredInterfaceNamespaces("ride"));
  const fallback = { defaultValue: "fallback" };
  assert.equal(engine.translate("ride", "perSeat", { amount: "5 TND" }, "fr"), "5 TND / PLACE");
  assert.equal(engine.translate("ride", "pickup", { area: "La Marsa" }, "fr"), "Départ : La Marsa");
  assert.equal(engine.translate("watch", "match", fallback, "fr"), "fallback");
  assert.equal(engine.translate("play", "createMatch", fallback, "fr"), "fallback");
  assert.equal(engine.translate("home", "hero.title", fallback, "fr"), "fallback");
});

test("route activation respects the translated reader surfaces and excludes untouched editors", async () => {
  const { interfaceProductForRoute } =
    await import("../apps/web/src/app/shell/interface-product-for-route.ts");
  const routes = {
    "/": "home",
    "/telegram": "home",
    "/play": "play",
    "/watch": "watch",
    "/teams/club-id": "teams",
    "/teams/control": "teams",
    "/teams/challenges/challenge-id": "teams",
    "/teams/games/game-id": "teams",
    "/teams/games/game-id/referee": "teams",
    "/tournaments": "teams",
    "/tournaments/tournament-id/bracket": "teams",
    "/tournaments/tournament-id/entries/entry-id/coaching": "teams",
    "/tournaments/tournament-id": "teams",
    "/tournaments/tournament-id/matches/match-id": "teams",
    "/pitch/venue-id": "pitch",
    "/rides/offers": "ride",
    "/places": "places",
    "/places/venue-id": "places",
    "/hooma": "community",
    "/hooma/community-id": "community",
    "/requests": "community",
    "/requests/new": "athletes",
    "/requests/request-id": "community",
    "/athletes": "athletes",
    "/athletes/new": "athletes",
    "/athletes/community-id": "athletes",
    "/athletes/gear-up": "athletes",
    "/athletes/gear-up/shops/place-id": "athletes",
    "/athletes/gear-up/products/product-id": "athletes",
    "/login": "profile",
    "/register": "profile",
    "/account/create": "profile",
    "/profile": "profile",
    "/profile/athlete": "profile",
    "/whistle": "inbox",
  } as const;
  for (const [path, product] of Object.entries(routes)) {
    assert.equal(interfaceProductForRoute(path, ""), product, path);
  }
  for (const path of [
    "/places/new",
    "/places/venue-id/edit",
    "/hooma/new",
    "/hooma/community-id/edit",
    "/requests/donations",
    "/requests/fundme",
    "/athletes/gear-up/add-store",
    "/athletes/gear-up/shops/shop-id/manage",
    "/rides/mine",
    "/rides/offers/new",
    "/profile/driver-card/register",
    "/admin",
  ]) {
    assert.equal(interfaceProductForRoute(path, ""), null, path);
  }
});

test("cold-entry Squad creation and standalone Request choices load the Athletes catalog", async () => {
  const { interfaceProductForRoute } =
    await import("../apps/web/src/app/shell/interface-product-for-route.ts");
  const runtime = await import("../packages/ui/src/i18n/instance.ts");
  const localized = await catalog("ar", "athletes");
  try {
    for (const [path, search, key] of [
      ["/athletes/new", "", "createCommunity"],
      ["/requests/new", "", "squadPublisher"],
      ["/requests/new", "?surface=ATHLETES", "squadMembers"],
    ] as const) {
      await runtime.setInterfaceProduct(null);
      await runtime.changeInterfaceLanguage("ar", { explicit: false });
      const product = interfaceProductForRoute(path, search);
      assert.equal(product, "athletes", path + search);
      await runtime.setInterfaceProduct(product);
      assert.equal(runtime.translate("athletes", key), localized.get(key), path + search);
      await runtime.changeInterfaceLanguage("en", { explicit: false });
    }
  } finally {
    await runtime.setInterfaceProduct(null);
    await runtime.changeInterfaceLanguage("en", { explicit: false });
  }
});

for (const namespace of ["places", "community", "athletes", "profile", "inbox"] as const) {
  test(`${namespace} has seven catalogs and preserves typed interpolation without loading Home`, async () => {
    const base = await catalog("en", namespace);
    assert.ok(base.size > 0);
    const variables = (line: string) => (line.match(/\{\{\s*[\w.]+\s*\}\}/g) ?? []).sort();
    for (const language of INTERFACE_LANGUAGES) {
      const localized = await catalog(language, namespace);
      assert.deepEqual([...localized.keys()].sort(), [...base.keys()].sort(), language);
      for (const [key, english] of base) {
        const text = localized.get(key)!;
        assert.ok(text.trim(), `${language}:${key}`);
        assert.deepEqual(variables(text), variables(english), `${language}:${key}`);
      }
    }
    const engine = await import("../packages/ui/src/i18n/engine.ts");
    const fallback = { defaultValue: "not loaded" };
    const lang = "es";
    await engine.activate(lang, [namespace]);
    const localized = await catalog(lang, namespace);
    const key = [...base.keys()].find((name) => base.get(name) !== localized.get(name));
    assert.ok(key, `${namespace} must carry localized copy`);
    assert.equal(engine.translate(namespace, key, fallback, lang), localized.get(key));
    assert.equal(engine.translate("home", "hero.title", fallback, lang), "not loaded");
  });
}

test("preparing the notification overlay keeps the route active across a language pick", async () => {
  const runtime = await import("../packages/ui/src/i18n/instance.ts");
  const english = await catalog("en", "places");
  const localized = await catalog("it", "places");
  const key = [...english.keys()].find((name) => english.get(name) !== localized.get(name));
  assert.ok(key);
  try {
    await runtime.setInterfaceProduct("places");
    await runtime.prepareInterfaceOverlay("inbox", runtime.currentInterfaceLanguage());
    await runtime.changeInterfaceLanguage("it", { explicit: false });
    assert.equal(runtime.currentInterfaceLanguage(), "it");
    assert.equal(runtime.translate("places", key), localized.get(key));
  } finally {
    await runtime.changeInterfaceLanguage("en", { explicit: false });
    await runtime.setInterfaceProduct("home");
  }
});
