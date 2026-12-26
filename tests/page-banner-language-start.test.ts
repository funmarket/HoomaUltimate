import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach } from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    return url.endsWith(".css")
      ? { format: "module", source: "export default {};", shortCircuit: true }
      : nextLoad(url, context);
  },
});

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
for (const key of ["window", "document", "HTMLElement", "Element", "Node", "navigator"]) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.localStorage.setItem("hooma.interfaceLanguage", "fr");

const React = await import("react");
Object.defineProperty(globalThis, "React", { value: React, configurable: true });
const { act, cleanup, render } = await import("@testing-library/react");
const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
const { PageBanner } = await import("../packages/frontend/src/page-banner/PageBanner");
const { changeInterfaceLanguage, currentInterfaceLanguage, setInterfaceProduct } =
  await import("@hooma/ui/i18n");

const originalFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

const pause = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

test("a saved French choice never asks for the English banner, and a later choice is followed", async () => {
  const locales: (string | null)[] = [];
  globalThis.fetch = async (input) => {
    locales.push(new URL(String(input)).searchParams.get("locale"));
    return Response.json({ placementId: "ATHLETES_TOP", enabled: false, slides: [] });
  };
  render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "https://api.example.test" } },
      React.createElement(PageBanner, { placementId: "ATHLETES_TOP" }),
    ),
  );
  // The page's own words load while the French ones are still on their way.
  void setInterfaceProduct("athletes");
  for (let turn = 0; turn < 100 && currentInterfaceLanguage() !== "fr"; turn++) await pause(20);
  await pause(50);
  assert.equal(currentInterfaceLanguage(), "fr");
  assert.deepEqual(locales, ["fr"]);

  await act(async () => {
    await changeInterfaceLanguage("it", { explicit: true });
  });
  await pause(20);
  assert.deepEqual(locales, ["fr", "it"]);
});
