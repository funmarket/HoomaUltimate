import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.js";

test("the organizer places and removes a game on Home without creating a link or touching the community share", async () => {
  const dom = installPitchDom("http://localhost/");
  const React = await dom.installReact();
  await (await import("@hooma/ui")).setInterfaceProduct("play");
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { EventShareControl } =
    await import("../packages/frontend/src/events/EventShareControl.tsx");
  const writes: Array<[string, string]> = [];
  let shared = false;
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/home-now-share")) {
      const method = init?.method ?? "GET";
      if (method === "GET") return jsonResponse({ shared, eligible: true });
      shared = method === "PUT";
      writes.push([method, path]);
      return new Response(null, { status: 204 });
    }
    return jsonResponse({ active: false });
  };
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(EventShareControl, { eventId: "game-1", canShareToHomeNow: true }),
      ),
    );
    fireEvent.click(await view.findByRole("button", { name: "Share to HOOMA NOW" }));
    await view.findByText("Shared to HOOMA NOW.");
    fireEvent.click(await view.findByRole("button", { name: "Remove from public HOOMA NOW" }));
    await view.findByText("Removed from public HOOMA NOW.");
    await waitFor(() =>
      assert.deepEqual(writes, [
        ["PUT", "/api/v1/events/game-1/home-now-share"],
        ["DELETE", "/api/v1/events/game-1/home-now-share"],
      ]),
    );
  } finally {
    cleanup();
    dom.restore();
  }
});
