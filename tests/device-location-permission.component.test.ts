import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createBrowserDeviceLocation } from "../packages/frontend/src/maps/device/browser-device-location.ts";
import { createDeviceLocationSession } from "../packages/frontend/src/maps/device/device-location-session.ts";
import { useDeviceLocationPermission } from "../packages/frontend/src/maps/device/useDeviceLocationPermission.ts";

test("React subscribes only to permission and detaches when the session changes or the screen unmounts", async () => {
  const { JSDOM } = createRequire(import.meta.url)("jsdom") as {
    JSDOM: new (html: string, options: { url: string }) => { window: Window };
  };
  const dom = new JSDOM("<!doctype html><body></body>", { url: "https://example.test" });
  const globals = ["window", "document"] as const;
  const previous = globals.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
  for (const key of globals) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
  }

  let prompts = 0;
  function browserSession(initialPermission: PermissionState) {
    const status = Object.assign(new EventTarget(), {
      name: "geolocation" as const,
      state: initialPermission,
      onchange: null,
    });
    let observerCount = 0;
    const add = status.addEventListener.bind(status);
    const remove = status.removeEventListener.bind(status);
    status.addEventListener = (type, listener) => {
      observerCount++;
      add(type, listener);
    };
    status.removeEventListener = (type, listener) => {
      observerCount--;
      remove(type, listener);
    };
    const session = createDeviceLocationSession(
      createBrowserDeviceLocation({
        geolocation: { getCurrentPosition: () => void prompts++ },
        permissions: { query: async () => status },
      }),
    );
    return { session, status, observers: () => observerCount };
  }

  const first = browserSession("prompt");
  const second = browserSession("denied");

  try {
    const { act, cleanup, renderHook, waitFor } = await import("@testing-library/react");
    try {
      const hook = renderHook(useDeviceLocationPermission, { initialProps: first.session });
      await waitFor(() => assert.equal(hook.result.current, "PROMPT"));

      act(() => {
        first.status.state = "granted";
        first.status.dispatchEvent(new Event("change"));
      });
      assert.equal(hook.result.current, "GRANTED");

      hook.rerender(second.session);
      await waitFor(() => assert.equal(hook.result.current, "DENIED"));
      act(() => {
        first.status.state = "prompt";
        first.status.dispatchEvent(new Event("change"));
      });
      assert.equal(hook.result.current, "DENIED");

      hook.unmount();
      first.session.dispose();
      second.session.dispose();
      assert.equal(first.observers(), 0);
      assert.equal(second.observers(), 0);
      assert.equal(prompts, 0);
    } finally {
      cleanup();
    }
  } finally {
    first.session.dispose();
    second.session.dispose();
    dom.window.close();
    for (const [index, key] of globals.entries()) {
      const descriptor = previous[index];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
