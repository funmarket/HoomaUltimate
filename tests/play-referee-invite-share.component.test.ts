import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("the organizer shares the referee invite, or copies it where there is no share sheet", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const stubbed = [...keys, "React", "fetch"];
  const previous = new Map(stubbed.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const define = (key: string, value: unknown) =>
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  for (const key of keys) define(key, (dom.window as unknown as Record<string, unknown>)[key]);
  define("fetch", async (input: string | URL | Request) => {
    const body = new URL(String(input)).pathname.endsWith("/link")
      ? { path: "/referee-invite#invite.token" }
      : { invite: { handle: "sam" } };
    return new Response(JSON.stringify(body), {
      headers: { "content-type": "application/json" },
    });
  });
  const shared: string[] = [];
  const copied: string[] = [];
  Object.defineProperty(dom.window.navigator, "clipboard", {
    value: { writeText: async (text: string) => void copied.push(text) },
  });

  try {
    const React = await import("react");
    define("React", React);
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { RefereeInviteCopy } =
      await import("../packages/frontend/src/events/RefereeInviteCopy.tsx");
    const open = () =>
      render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(RefereeInviteCopy, { eventId: "game-one" }),
        ),
      );
    const link = "http://localhost/referee-invite#invite.token";

    const withoutSheet = open();
    fireEvent.click(await withoutSheet.findByText("Copy referee invite link"));
    await waitFor(() => assert.deepEqual(copied, [link]));
    cleanup();

    Object.defineProperty(dom.window.navigator, "share", {
      configurable: true,
      value: async (data: { url: string }) => void shared.push(data.url),
    });
    const withSheet = open();
    fireEvent.click(await withSheet.findByText("Share referee invite"));
    await waitFor(() => assert.deepEqual(shared, [link]));
    assert.deepEqual(copied, [link]);
    cleanup();
  } finally {
    for (const [key, descriptor] of previous)
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    dom.window.close();
  }
});
