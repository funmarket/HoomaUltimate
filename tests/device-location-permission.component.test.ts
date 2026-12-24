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

test("onboarding permission is optional, reuses a grant and ignores an acquisition after unmount", async () => {
  const { JSDOM } = createRequire(import.meta.url)("jsdom");
  const dom = new JSDOM("<!doctype html><body></body>", { url: "https://example.test" });
  const globals = ["window", "document", "navigator"] as const;
  const previous = globals.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
  let calls = 0;
  let observers = 0;
  let complete: (() => void) | undefined;
  const permission = Object.assign(new EventTarget(), { state: "granted" as PermissionState });
  const add = permission.addEventListener.bind(permission);
  const remove = permission.removeEventListener.bind(permission);
  permission.addEventListener = (type, listener) => {
    observers++;
    add(type, listener);
  };
  permission.removeEventListener = (type, listener) => {
    observers--;
    remove(type, listener);
  };
  const browser = {
    permissions: { query: async () => permission },
    geolocation: {
      getCurrentPosition(success: PositionCallback, failure: PositionErrorCallback) {
        calls++;
        complete = () => failure({ code: 1 } as GeolocationPositionError);
        void success;
      },
    },
  };
  for (const key of globals)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: key === "navigator" ? browser : dom.window[key],
    });
  try {
    const React = await import("react");
    const { act, cleanup, render, waitFor } = await import("@testing-library/react");
    const { DeviceLocationPermissionControl } =
      await import("../packages/frontend/src/maps/device/DeviceLocationPermissionControl.tsx");
    try {
      const view = render(
        React.createElement(
          "form",
          null,
          React.createElement(DeviceLocationPermissionControl),
          React.createElement("button", { type: "submit" }, "Create account"),
        ),
      );
      await view.findByText(
        "Device location is allowed. Nearby features request a position only when you use them.",
      );
      assert.equal(calls, 0, "a prior browser grant does not trigger GPS on onboarding");
      assert.equal(
        view.getByRole("button", { name: "Create account" }).hasAttribute("disabled"),
        false,
      );
      await act(async () => {
        permission.state = "denied";
        permission.dispatchEvent(new Event("change"));
      });
      const action = view.getByRole("button", { name: "Allow device location" });
      assert.equal(
        action.getAttribute("type"),
        "button",
        "permission cannot submit the account form",
      );
      act(() => action.click());
      assert.equal(calls, 1);
      assert.equal(
        view.getByRole("button", { name: "Create account" }).hasAttribute("disabled"),
        false,
        "a pending GPS action must not block account creation",
      );
      await act(async () => complete?.());
      await view.findByText(/Location is blocked/);
      assert.equal(action.hasAttribute("disabled"), false, "permission failure remains retryable");
      await act(async () => {
        permission.state = "granted";
        permission.dispatchEvent(new Event("change"));
      });
      await view.findByText(
        "Device location is allowed. Nearby features request a position only when you use them.",
      );
      await act(async () => {
        permission.state = "prompt";
        permission.dispatchEvent(new Event("change"));
      });
      act(() => view.getByRole("button", { name: "Allow device location" }).click());
      view.unmount();
      await act(async () => complete?.());
      await waitFor(() => assert.equal(observers, 0));
      assert.equal(calls, 2, "no background acquisition or automatic retry");
    } finally {
      cleanup();
    }
  } finally {
    dom.window.close();
    for (const [index, key] of globals.entries()) {
      const descriptor = previous[index];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
