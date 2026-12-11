import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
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
    const navBefore = navLabels();
    assert.ok(view.getByText("Accès rapide"));

    fireEvent.click(view.getByRole("button", { name: /Profil et compte/ }));
    const menu = document.querySelector(".hooma-account-menu");
    const rows = [...menu.querySelectorAll(":scope > button, :scope > div > button")];
    assert.match(rows[0].textContent, /HOOMA Passport/, "HOOMA Passport stays first");
    assert.match(rows[1].textContent, /Langue/, "Language is second, directly below HOOMA Passport");

    fireEvent.click(rows[1]);
    assert.ok(view.getByText(/Déjà traduit/), "the picker says which screens are translated");
    fireEvent.click(view.getByRole("radio", { name: "العربية" }));

    await waitFor(() => assert.ok(view.getByText("وصول سريع")));
    assert.deepEqual(bannerLocales, ["ar"], "the page banner follows the same choice");
    await waitFor(() => assert.deepEqual(savedLanguages, ["ar"]));
    assert.equal(ui.readStoredLanguageChoice(), "ar");
    assert.equal(document.documentElement.lang, "ar");
    assert.equal(document.documentElement.dataset.hoomaTextDirection, "rtl");
    assert.notEqual(document.documentElement.dir, "rtl", "the layout is never mirrored");
    assert.deepEqual(navLabels(), navBefore, "bottom menu keeps its labels and order");
    assert.deepEqual(navBefore, ["Home", "Play", "Watch", "HOOMA", "Athletes"]);
    assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, timeZone);
    // Gateway names are BOSS's product names and stay as written.
    assert.ok(view.getByText("Teams"));
    assert.ok(view.getByText("دوّر على ملعب"));

    // A reload: the explicit choice outranks the browser's French hint.
    assert.equal(ui.resolveInitialInterfaceLanguage(), "ar");
  } finally {
    cleanup();
    await ui.changeInterfaceLanguage("en", { explicit: false });
    dom.window.close();
  }
});
