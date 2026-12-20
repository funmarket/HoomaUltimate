import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("organiser attendance panel marks and undoes a no-show, leaves attended players alone", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const originalFetch = globalThis.fetch;
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  let ana = "CONFIRMED";
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push(`${method} ${pathname}`);
    if (pathname.endsWith("/attended")) {
      ana = "ATTENDED";
      return new Response(null, { status: 204 });
    }
    if (pathname.endsWith("/no-show")) {
      ana = method === "PUT" ? "NO_SHOW" : "CONFIRMED";
      return new Response(null, { status: 204 });
    }
    return new Response(
      JSON.stringify({
        window: {
          opensAt: "2026-01-01T00:00:00.000Z",
          closesAt: "2026-01-02T00:00:00.000Z",
          open: true,
        },
        presentWindow: {
          opensAt: "2026-01-01T00:00:00.000Z",
          closesAt: "2026-01-02T00:00:00.000Z",
          open: true,
        },
        players: [
          {
            userId: "u1",
            status: ana,
            presentation: { displayName: "Ana", username: "ana", photoUrl: null },
          },
          {
            userId: "u2",
            status: "ATTENDED",
            presentation: { displayName: "Bo", username: "bo", photoUrl: null },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, render, fireEvent } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    await (await import("@hooma/ui")).setInterfaceProduct("play");
    const { EventAttendancePanel } =
      await import("../packages/frontend/src/events/EventAttendancePanel.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(EventAttendancePanel, { eventId: "e1" }),
      ),
    );
    const until = async (check: () => boolean) => {
      for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 20));
      assert.ok(check());
    };
    const buttons = () => [...view.container.querySelectorAll("button")].map((b) => b.textContent);
    await until(() => buttons().length === 2);
    assert.deepEqual(
      buttons(),
      ["Mark attended", "Mark no-show"],
      "attended player has no control",
    );
    fireEvent.click(view.getByRole("button", { name: "Mark no-show", exact: true }));
    await until(() => buttons()[0] === "Undo no-show");
    assert.match(view.container.textContent ?? "", /No-show/);
    fireEvent.click(view.container.querySelector("button")!);
    await until(() => buttons().includes("Mark no-show"));
    fireEvent.click(view.getByRole("button", { name: "Mark attended", exact: true }));
    await until(
      () => view.container.querySelector('[data-attendance-status="CONFIRMED"]') === null,
    );
    assert.equal(buttons().length, 0);
    assert.ok(calls.includes("PUT /api/v1/events/e1/attendance/u1/attended"));
    assert.ok(calls.includes("PUT /api/v1/events/e1/attendance/u1/no-show"));
    assert.ok(calls.includes("DELETE /api/v1/events/e1/attendance/u1/no-show"));
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, d] of previous) {
      if (d) Object.defineProperty(globalThis, key, d);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});

test("attendance panel survives an invalid response and hides marking while the window is closed", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const originalFetch = globalThis.fetch;
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  let body: unknown = [{ userId: "u1", status: "CONFIRMED" }];
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, render } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    await (await import("@hooma/ui")).setInterfaceProduct("play");
    const { EventAttendancePanel } =
      await import("../packages/frontend/src/events/EventAttendancePanel.tsx");
    const mount = () =>
      render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(EventAttendancePanel, { eventId: "e1" }),
        ),
      );
    const until = async (check: () => boolean) => {
      for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 20));
      assert.ok(check());
    };
    let view = mount();
    await until(() => /could not be loaded/.test(view.container.textContent ?? ""));
    assert.equal(view.container.querySelectorAll("li").length, 0, "no fabricated roster");
    cleanup();

    body = {
      window: {
        opensAt: "2026-01-01T00:00:00.000Z",
        closesAt: "2026-01-02T00:00:00.000Z",
        open: false,
      },
      players: [{ userId: "u1", status: "CONFIRMED", reconfirmedAt: null, presentation: null }],
    };
    view = mount();
    await until(() => view.container.querySelectorAll("li").length === 1);
    assert.equal(view.container.querySelectorAll("button").length, 0);
    assert.match(view.container.textContent ?? "", /not open right now/);
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, d] of previous) {
      if (d) Object.defineProperty(globalThis, key, d);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
