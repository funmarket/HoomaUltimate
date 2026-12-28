import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    // Lets a test make one language's catalog chunks fail to load, as a dropped connection would.
    if (
      globalThis.failCatalogLanguage &&
      url.includes(`/catalogs/${globalThis.failCatalogLanguage}/`)
    ) {
      throw new Error("catalog chunk failed to load");
    }
    if (globalThis.heldHomeCatalog && url.includes("/catalogs/pt-BR/home.js")) {
      const result = nextLoad(url, context);
      globalThis.heldHomeCatalog.entered();
      return {
        ...result,
        source:
          "await globalThis.heldHomeCatalog.release;\n" + Buffer.from(result.source).toString(),
      };
    }
    return nextLoad(url, context);
  },
});

// prettier-ignore
function installDom(languages) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  Object.defineProperty(window.navigator, "languages", { value: languages, configurable: true });
  for (const name of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "localStorage"]) {
    Object.defineProperty(globalThis, name, {
      value: name === "window" ? window : name === "localStorage" ? window.localStorage : window[name] ?? window.document,
      configurable: true,
    });
  }
  Object.defineProperty(globalThis, "document", { value: window.document, configurable: true });
  window.HTMLElement.prototype.showPopover = function showPopover() {
    this.setAttribute("data-popover-open", "");
  };
  window.HTMLElement.prototype.hidePopover = function hidePopover() {
    this.removeAttribute("data-popover-open");
  };
  const nativeMatches = window.Element.prototype.matches;
  window.Element.prototype.matches = function matches(selector) {
    if (selector === ":popover-open") return this.hasAttribute("data-popover-open");
    return nativeMatches.call(this, selector);
  };
  window.matchMedia = (query) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    dispatchEvent: () => false,
  });
  return dom;
}

// prettier-ignore
test("Home journey: Language sits under HOOMA Passport, Arabic switches text, banner and saved choice, layout unchanged", async () => {
  const dom = installDom(["fr-FR"]);
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { render, fireEvent, waitFor, cleanup, act } = await import("@testing-library/react");
  const ui = await import("@hooma/ui");
  const { chooseInterfaceLanguage } = await import("../packages/frontend/src/interface-language.ts");
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const bannerLocales = [];
  const savedLanguages = [];
  const api = {
    pageBanners: { setLocale: (locale) => bannerLocales.push(locale) },
    identity: {
      updateInterfaceLanguage: async (input) => {
        savedLanguages.push(input.language);
        return input;
      },
    },
  };

  // Nobody has chosen yet: the browser hint (French) applies, and nothing is stored as a choice.
  await act(() => ui.startInterfaceLanguage());
  assert.equal(ui.currentInterfaceLanguage(), "fr");
  assert.equal(ui.readStoredLanguageChoice(), null);

  function Screen() {
    const current = React.useSyncExternalStore(
      ui.subscribeInterfaceLanguage,
      ui.currentInterfaceLanguage,
    );
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(ui.HoomaAccountHeader, {
        user: { displayName: "Sam", username: "sam", photoUrl: null },
        loading: false,
        sections: [],
        identityAction: { label: "HOOMA Passport", onSelect() {} },
        onHome() {},
        onGuestProfile() {},
        language: {
          current,
          onChoose: (language) => void chooseInterfaceLanguage(api, language, { signedIn: true }),
        },
      }),
      React.createElement(ui.HomeGateway, {}),
      React.createElement(ui.HoomaBottomNav, { pathname: "/", onNavigate() {} }),
    );
  }

  try {
    const view = render(React.createElement(Screen));
    const navLabels = () =>
      [...document.querySelectorAll(".hooma-bottom-nav__label")].map((node) => node.textContent);
    const navHrefs = () =>
      [...document.querySelectorAll(".hooma-bottom-nav a")].map((node) =>
        node.getAttribute("href"),
      );
    const navHrefsBefore = navHrefs();
    assert.deepEqual(navLabels(), ["Accueil", "Jouer", "Arena", "Athlètes", "Regarder"]);
    assert.ok(view.getByText("Accès rapide"));

    fireEvent.click(view.getByRole("button", { name: /Profil et compte/ }));
    const menu = document.querySelector(".hooma-account-menu");
    const rows = [...menu.querySelectorAll(":scope > button, :scope > div > button")];
    assert.match(rows[0].textContent, /HOOMA Passport/, "HOOMA Passport stays first");
    assert.match(rows[1].textContent, /Langue/, "Language is second, directly below HOOMA Passport");

    fireEvent.click(rows[1]);
    assert.ok(view.getByText(/découverte dans Watch/), "the picker says which screens are translated");
    fireEvent.click(view.getByRole("radio", { name: "العربية" }));

    await waitFor(() => assert.ok(view.getByText("قصة عربي")));
    assert.deepEqual(bannerLocales, ["ar"], "the page banner follows the same choice");
    await waitFor(() => assert.deepEqual(savedLanguages, ["ar"]));
    assert.equal(ui.readStoredLanguageChoice(), "ar");
    assert.equal(document.documentElement.lang, "ar");
    assert.equal(document.documentElement.dataset.hoomaTextDirection, "rtl");
    assert.notEqual(document.documentElement.dir, "rtl", "the layout is never mirrored");
    assert.deepEqual(navHrefs(), navHrefsBefore, "bottom menu keeps its order and place");
    assert.deepEqual(navLabels(), ["الرئيسية", "العب", "الساحة", "الرياضيون", "شاهد"]);
    assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, timeZone);
    // Gateway names are BOSS's product names and stay as written.
    assert.ok(view.getByText("Teams"));
    assert.ok(view.getByText("الملاعب"));

    // A reload: the explicit choice outranks the browser's French hint.
    assert.equal(ui.resolveInitialInterfaceLanguage(), "ar");
  } finally {
    cleanup();
    await ui.changeInterfaceLanguage("en", { explicit: false });
    dom.window.close();
  }
});

// prettier-ignore
test("account save: the final pick wins even when an earlier save finishes last, and text never waits", async () => {
  const dom = installDom(["en-US"]);
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { render, waitFor, cleanup } = await import("@testing-library/react");
  const ui = await import("@hooma/ui");
  const { chooseInterfaceLanguage } = await import("../packages/frontend/src/interface-language.ts");

  let account = null;
  const sent = [];
  const held = [];
  const bannerLocales = [];
  const api = {
    pageBanners: { setLocale: (locale) => bannerLocales.push(locale) },
    identity: {
      updateInterfaceLanguage: (input) => {
        sent.push(input.language);
        return new Promise((resolve) => held.push(() => { account = input.language; resolve(input); }));
      },
    },
  };
  try {
    const view = render(React.createElement(ui.HomeGateway, {}));
    const french = chooseInterfaceLanguage(api, "fr", { signedIn: true });
    await waitFor(() => assert.ok(view.getByText("Accès rapide")));
    const italian = chooseInterfaceLanguage(api, "it", { signedIn: true });
    const arabic = chooseInterfaceLanguage(api, "ar", { signedIn: true });
    // French is still saving: Arabic text and the Arabic banner are already on screen.
    await waitFor(() => assert.ok(view.getByText("قصة عربي")));
    assert.deepEqual(bannerLocales, ["fr", "it", "ar"]);
    assert.deepEqual(sent, ["fr"], "one save at a time");
    assert.equal(await italian, "superseded", "a pick replaced while waiting is never sent");

    held.shift()();
    assert.equal(await french, "superseded");
    await waitFor(() => assert.deepEqual(sent, ["fr", "ar"]));
    held.shift()();
    assert.equal(await arabic, "saved");
    assert.equal(account, "ar", "a fresh session reads the final choice");
  } finally {
    cleanup();
    await ui.changeInterfaceLanguage("en", { explicit: false });
    dom.window.close();
  }
});

test("account save: an earlier failure never blocks a newer save; only the newest failure is reported", async () => {
  const { createAccountLanguageSave } =
    await import("../packages/frontend/src/interface-language.ts");
  const outcomes = { fr: "reject", ar: "resolve", de: "reject" };
  const sent = [];
  const save = createAccountLanguageSave(async (language) => {
    sent.push(language);
    if (outcomes[language] === "reject") throw new Error("offline");
  });
  const french = save("fr");
  const arabic = save("ar");
  assert.equal(await french, "superseded");
  assert.equal(await arabic, "saved");
  assert.equal(await save("de"), "failed");
  assert.deepEqual(sent, ["fr", "ar", "de"]);
});

// prettier-ignore
test("a language that cannot load changes nothing: banner back, nothing kept or saved, and a later tap loads it", async () => {
  const dom = installDom(["en-US"]);
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { render, waitFor, cleanup } = await import("@testing-library/react");
  const ui = await import("@hooma/ui");
  const { chooseInterfaceLanguage } = await import("../packages/frontend/src/interface-language.ts");

  const savedLanguages = [];
  const bannerLocales = [];
  const api = {
    pageBanners: { setLocale: (locale) => bannerLocales.push(locale) },
    identity: { updateInterfaceLanguage: async (input) => { savedLanguages.push(input.language); return input; } },
  };
  try {
    const view = render(React.createElement(ui.HomeGateway, {}));
    assert.equal(await chooseInterfaceLanguage(api, "fr", { signedIn: true }), "saved");
    await waitFor(() => assert.ok(view.getByText("Accès rapide")));

    // German cannot load: French stays on screen, banner returns to French, German is not kept or saved.
    globalThis.failCatalogLanguage = "de";
    assert.equal(await chooseInterfaceLanguage(api, "de", { signedIn: true }), "unavailable");
    assert.equal(ui.currentInterfaceLanguage(), "fr");
    assert.ok(view.getByText("Accès rapide"), "French text is not corrupted by the failed German attempt");
    assert.equal(document.documentElement.lang, "fr");
    assert.equal(ui.readStoredLanguageChoice(), "fr");
    assert.deepEqual(bannerLocales, ["fr", "de", "fr"]);
    assert.deepEqual(savedLanguages, ["fr"]);

    // The connection is back: tapping German again really loads it, despite the earlier failure.
    globalThis.failCatalogLanguage = undefined;
    assert.equal(await chooseInterfaceLanguage(api, "de", { signedIn: true }), "saved");
    await waitFor(() => assert.ok(view.getByText("Schnellzugriff")));
    assert.equal(ui.readStoredLanguageChoice(), "de");
    assert.deepEqual(savedLanguages, ["fr", "de"]);
  } finally {
    globalThis.failCatalogLanguage = undefined;
    cleanup();
    await ui.changeInterfaceLanguage("en", { explicit: false });
    dom.window.close();
  }
});

// prettier-ignore
test("an older pick that fails after a newer pick was made never touches the banner, device or account", async () => {
  const dom = installDom(["en-US"]);
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { render, waitFor, cleanup } = await import("@testing-library/react");
  const ui = await import("@hooma/ui");
  const { chooseInterfaceLanguage } = await import("../packages/frontend/src/interface-language.ts");

  const savedLanguages = [];
  const bannerLocales = [];
  const api = {
    pageBanners: { setLocale: (locale) => bannerLocales.push(locale) },
    identity: { updateInterfaceLanguage: async (input) => { savedLanguages.push(input.language); return input; } },
  };
  try {
    const view = render(React.createElement(ui.HomeGateway, {}));
    globalThis.failCatalogLanguage = "de";
    const german = chooseInterfaceLanguage(api, "de", { signedIn: true });
    const italian = chooseInterfaceLanguage(api, "it", { signedIn: true });
    assert.equal(await german, "superseded");
    assert.equal(await italian, "saved");
    await waitFor(() => assert.ok(view.getByText("Azioni rapide")));
    assert.deepEqual(bannerLocales, ["de", "it"], "the failed older pick does not move the banner back");
    assert.deepEqual(savedLanguages, ["it"]);
    assert.equal(ui.readStoredLanguageChoice(), "it");
    assert.equal(ui.currentInterfaceLanguage(), "it");
  } finally {
    globalThis.failCatalogLanguage = undefined;
    cleanup();
    await ui.changeInterfaceLanguage("en", { explicit: false });
    dom.window.close();
  }
});

test("an account language is not copied into the shared device preference", async () => {
  const dom = installDom(["en-US"]);
  const React = await import("react");
  const { renderHook, waitFor, cleanup } = await import("@testing-library/react");
  const ui = await import("@hooma/ui");
  const { useAccountInterfaceLanguage } =
    await import("../packages/frontend/src/interface-language.ts");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const transport = { baseUrl: "https://example.invalid" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ enabled: false, slides: [] }));
  try {
    const view = renderHook(({ account }) => useAccountInterfaceLanguage(account), {
      initialProps: { account: { id: "one", interfaceLanguage: "fr" } },
      wrapper: ({ children }) =>
        React.createElement(HoomaFrontendProvider, { transport }, children),
    });
    await waitFor(() => assert.equal(ui.currentInterfaceLanguage(), "fr"));
    assert.equal(ui.readStoredLanguageChoice(), null);
    view.rerender({ account: { id: "two", interfaceLanguage: "it" } });
    await waitFor(() => assert.equal(ui.currentInterfaceLanguage(), "it"));
    view.rerender({ account: { id: "three", interfaceLanguage: null } });
    await waitFor(() => assert.equal(ui.currentInterfaceLanguage(), "en"));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    await ui.changeInterfaceLanguage("en", { explicit: false });
    dom.window.close();
  }
});

test("leaving Home while its catalog is in flight does not hold the Play language choice", async () => {
  const ui = await import("@hooma/ui");
  let release;
  let entered;
  const inFlight = new Promise((resolve) => {
    entered = resolve;
  });
  globalThis.heldHomeCatalog = {
    entered,
    release: new Promise((resolve) => {
      release = resolve;
    }),
  };
  await ui.setInterfaceProduct("home");
  const pick = ui.changeInterfaceLanguage("pt-BR", { explicit: false });
  let deadline;
  try {
    await Promise.race([
      inFlight,
      new Promise((_, reject) => {
        deadline = setTimeout(() => reject(Error("Home import did not start")), 3000);
      }),
    ]);
    clearTimeout(deadline);
    void ui.setInterfaceProduct("play");
    assert.equal(
      await Promise.race([
        pick,
        new Promise((_, reject) => {
          deadline = setTimeout(() => reject(Error("Inactive Home import blocked Play")), 3000);
        }),
      ]),
      "applied",
    );
    assert.equal(ui.translate("play", "createMatch"), "Criar partida");
    assert.equal(ui.translate("play", "noSuchKey"), "This screen didn’t load.");
  } finally {
    clearTimeout(deadline);
    release();
    await pick.catch(() => undefined);
    await ui.changeInterfaceLanguage("en", { explicit: false });
    await ui.setInterfaceProduct("home");
  }
});

test("an ended account cannot send a queued language write", async () => {
  const { createAccountLanguageSave } =
    await import("../packages/frontend/src/interface-language.ts");
  const sent = [];
  let finish;
  let account = "first";
  const save = createAccountLanguageSave((language) => {
    sent.push(language);
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const first = save("fr", () => account === "first");
  const queued = save("it", () => account === "first");
  account = "second";
  finish();
  assert.equal(await first, "superseded");
  assert.equal(await queued, "superseded");
  assert.deepEqual(sent, ["fr"]);
});
