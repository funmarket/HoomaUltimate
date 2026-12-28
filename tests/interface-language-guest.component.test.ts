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

function installDom(languages: readonly string[] = ["en-US"]) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  Object.defineProperty(window.navigator, "languages", { value: languages, configurable: true });
  for (const name of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "localStorage",
  ] as const) {
    Object.defineProperty(globalThis, name, {
      value:
        name === "window"
          ? window
          : name === "localStorage"
            ? window.localStorage
            : name === "document"
              ? window.document
              : window[name],
      configurable: true,
    });
  }
  window.HTMLElement.prototype.showPopover = function showPopover() {
    this.setAttribute("data-popover-open", "");
  };
  window.HTMLElement.prototype.hidePopover = function hidePopover() {
    this.removeAttribute("data-popover-open");
  };
  const nativeMatches = window.Element.prototype.matches;
  window.Element.prototype.matches = function matches(selector: string) {
    if (selector === ":popover-open") return this.hasAttribute("data-popover-open");
    return nativeMatches.call(this, selector);
  };
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
  return dom;
}

async function renderVisitorHeader(options: { languages?: readonly string[] } = {}) {
  const dom = installDom(options.languages ?? ["en-US"]);
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const ui = await import("@hooma/ui");
  const { HoomaFrontendProvider, useInterfaceLanguageControl } = await import("@hooma/frontend");

  await act(async () => {
    await ui.changeInterfaceLanguage("en", { explicit: false });
  });

  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  const guestNavigations: string[] = [];
  let menuOpens = 0;

  globalThis.fetch = async (input, init) => {
    requests.push(`${init?.method ?? "GET"} ${String(input)}`);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  function VisitorScreen() {
    const languageControl = useInterfaceLanguageControl(null);
    const { t } = ui.useHoomaTranslation("common");
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(ui.HoomaAccountHeader, {
        user: null,
        loading: false,
        sections: [],
        identityAction: { label: "HOOMA Passport", onSelect() {} },
        language: languageControl,
        onHome() {},
        onGuestProfile: () => guestNavigations.push("/login"),
        onMenuOpen: () => {
          menuOpens += 1;
        },
      }),
      React.createElement("p", { "data-testid": "sample-copy" }, t("account.home")),
    );
  }

  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(VisitorScreen),
    ),
  );

  return {
    dom,
    ui,
    view,
    act,
    fireEvent,
    waitFor,
    requests,
    guestNavigations,
    menuOpens: () => menuOpens,
    async dispose() {
      cleanup();
      await act(async () => {
        await ui.changeInterfaceLanguage("en", { explicit: false });
      });
      globalThis.fetch = originalFetch;
      dom.window.close();
    },
  };
}

test("a visitor opens the menu, picks العربية, and the page turns Arabic", async () => {
  const ctx = await renderVisitorHeader();
  try {
    const trigger = ctx.view.getByRole("button", { name: "HOOMA account" });
    ctx.fireEvent.click(trigger);

    assert.deepEqual(ctx.guestNavigations, [], "opening the visitor menu does not jump to Login");
    const menu = document.querySelector(".hooma-account-menu");
    assert.ok(menu?.hasAttribute("data-popover-open"), "visitor menu popover is open");

    const arabicOption = ctx.view.getByRole("radio", { name: "العربية" });
    ctx.fireEvent.click(arabicOption);

    await ctx.waitFor(() => {
      assert.equal(ctx.view.getByTestId("sample-copy").textContent, "رئيسية HOOMA");
    });
    assert.equal(document.documentElement.lang, "ar");
    assert.equal(document.documentElement.dataset.hoomaTextDirection, "rtl");

    ctx.fireEvent.click(ctx.view.getByRole("button", { name: "حساب HOOMA" }));
    ctx.fireEvent.click(ctx.view.getByRole("button", { name: "سجّل الدخول أو أنشئ حسابًا" }));
    assert.deepEqual(ctx.guestNavigations, ["/login"]);
  } finally {
    await ctx.dispose();
  }
});

test("the choice survives a reload", async () => {
  const ctx = await renderVisitorHeader({ languages: ["en-US"] });
  try {
    ctx.fireEvent.click(ctx.view.getByRole("button", { name: "HOOMA account" }));
    ctx.fireEvent.click(ctx.view.getByRole("radio", { name: "العربية" }));

    await ctx.waitFor(() => {
      assert.equal(ctx.ui.readStoredLanguageChoice(), "ar");
    });
    assert.equal(
      window.localStorage.getItem(ctx.ui.INTERFACE_LANGUAGE_STORAGE_KEY),
      "ar",
      "choice is stored via storeLanguageChoice",
    );
    assert.equal(
      ctx.ui.resolveInitialInterfaceLanguage(),
      "ar",
      "a reload resolves the stored Arabic choice over the English browser hint",
    );
  } finally {
    await ctx.dispose();
  }
});

test("no account request is made", async () => {
  const ctx = await renderVisitorHeader();
  try {
    ctx.fireEvent.click(ctx.view.getByRole("button", { name: "HOOMA account" }));
    ctx.fireEvent.click(ctx.view.getByRole("radio", { name: "العربية" }));

    await ctx.waitFor(() => {
      assert.equal(document.documentElement.lang, "ar");
    });
    assert.equal(
      ctx.menuOpens(),
      0,
      "visitor menu does not trigger signed-in account authority load",
    );
    assert.deepEqual(
      ctx.requests.filter((entry) => entry.includes("/api/v1/me")),
      [],
      "no account API request is made for a visitor",
    );
  } finally {
    await ctx.dispose();
  }
});
