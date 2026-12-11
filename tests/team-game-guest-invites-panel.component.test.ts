import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });

test("an invited player sees the match invitation and joins as a guest", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const rtl = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { TeamGameGuestInvitesPanel } =
    await import("../packages/frontend/src/teams/TeamGameGuestInvitesPanel.js");

  let invites: unknown[] = [
    {
      id: "i1",
      gameId: "g1",
      side: "HOME",
      status: "PENDING",
      createdAt: "2026-06-01T10:00:00.000Z",
      invitedUserId: "u1",
      invitedUsername: "dana",
      teamName: "Home FC",
      opponentName: "Away FC",
      scheduledAt: null,
    },
  ];
  const accepted: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/v1/teams/games/guest-invites/incoming") return json(invites);
    if (url.pathname === "/api/v1/teams/games/guest-invites/i1/accept" && init?.method === "POST") {
      accepted.push("i1");
      invites = [];
      return json({ status: "ACCEPTED" });
    }
    return json({ error: { message: "unexpected" } }, 500);
  }) as typeof fetch;

  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(TeamGameGuestInvitesPanel, {}),
    ),
  );
  await view.findByText("Home FC");
  rtl.fireEvent.click(view.getByText("Join as guest"));
  await rtl.waitForElementToBeRemoved(() => view.queryByText("Home FC"));
  assert.deepEqual(accepted, ["i1"]);
  rtl.cleanup();
});
