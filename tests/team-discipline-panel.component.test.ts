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

test("the Coach issues a Yellow Card and sees a Red with its Team Room suspension", async () => {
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
  const { TeamDisciplinePanel } =
    await import("../packages/frontend/src/teams/TeamDisciplinePanel.js");

  const posts: string[] = [];
  const cards: unknown[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/v1/teams/t1/discipline") return json({ cards });
    if (url.pathname === "/api/v1/teams/t1/players/u1/yellow-cards" && init?.method === "POST") {
      posts.push(String(init.body));
      cards.push({
        id: "c1",
        teamId: "t1",
        userId: "u1",
        kind: "RED",
        reason: "Second yellow",
        createdAt: "2026-06-01T10:00:00.000Z",
        suspendedUntil: "2026-06-04T10:00:00.000Z",
        voidedAt: null,
        voidReason: null,
      });
      return json({}, 201);
    }
    return json({ error: { message: "unexpected" } }, 500);
  }) as typeof fetch;

  const players = [
    {
      id: "p1",
      userId: "u1",
      joinedAt: "",
      user: { presentation: { displayName: "Dana", username: "dana" } },
    },
  ];
  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(TeamDisciplinePanel, { teamId: "t1", players }),
    ),
  );
  await view.findByText("No cards.");
  rtl.fireEvent.change(view.getByLabelText("Player"), { target: { value: "u1" } });
  rtl.fireEvent.change(view.getByLabelText("Reason"), { target: { value: "Second yellow" } });
  rtl.fireEvent.click(view.getByText("Issue Yellow Card"));
  await view.findByText(/Team Room suspended until/);
  assert.deepEqual(posts, ['{"reason":"Second yellow"}']);
  rtl.cleanup();
});
