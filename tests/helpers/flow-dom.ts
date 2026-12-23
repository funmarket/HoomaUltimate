import { registerHooks } from "node:module";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    // No WebGL here: the picker falls back to its address field, as on a device without maps.
    if (url.includes("/node_modules/maplibre-gl/"))
      return {
        format: "module",
        source: ["Map", "Marker", "NavigationControl", "LngLatBounds", "Popup"]
          .map((name) => `export class ${name} { constructor() { throw new Error("no WebGL"); } }`)
          .join("\n")
          .concat("\nexport function setWorkerUrl() {}\nexport default {};"),
        shortCircuit: true,
      };
    return nextLoad(url, context);
  },
});

/** A browser-like page for a step flow: a working dialog, and form data read from the page's own form. */
export async function openFlowDom(respond: (url: string, init?: RequestInit) => unknown) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const { window } = dom;
  const dialog = window.HTMLDialogElement.prototype;
  dialog.showModal = function showModal() {
    this.open = true;
  };
  dialog.close = function close() {
    this.open = false;
  };
  for (const [key, value] of Object.entries({
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    FormData: window.FormData,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
    new Response(JSON.stringify(respond(String(input), init)), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  await (await import("@hooma/ui/i18n")).prepareInterfaceOverlay("play", "en");
  return { React, rtl: await import("@testing-library/react") };
}
