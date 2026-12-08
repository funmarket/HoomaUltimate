import { JSDOM } from "jsdom";

const KEYS = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];

/** Installs a JSDOM window as the globals the Pitch component tests render into. */
export function installPitchDom(url = "http://localhost/pitch/manage?placeId=place-1") {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url });
  const previous = new Map(
    KEYS.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of KEYS)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  return {
    async installReact() {
      const React = await import("react");
      Object.defineProperty(globalThis, "React", {
        value: React,
        configurable: true,
        writable: true,
      });
      return React;
    },
    restore() {
      globalThis.fetch = originalFetch;
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
      else Reflect.deleteProperty(globalThis, "React");
      dom.window.close();
    },
  };
}

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
