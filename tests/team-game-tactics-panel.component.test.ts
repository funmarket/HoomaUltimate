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

const person = (id: string, name: string) => ({
  id,
  side: "HOME",
  source: "TEAM_PLAYER",
  user: { id: `u-${id}`, presentation: { displayName: name, username: name.toLowerCase() } },
});

const side = (prefix: string) => ({
  participants: ["1", "2", "3", "4", "5", "6"].map((n) => person(`${prefix}${n}`, `${prefix}${n}`)),
  formation: {
    id: `f-${prefix}`,
    side: prefix === "h" ? "HOME" : "AWAY",
    name: `${prefix} plan`,
    formation: "2-2",
    matchFormat: "FIVE_V_FIVE",
    published: true,
    isCurrent: true,
    slots: ["1", "2", "3", "4", "5"].map((n, index) => ({
      participantId: `${prefix}${n}`,
      position: index === 0 ? "GK" : "ANY",
      x: 50,
      y: 20 + index * 10,
      isStarter: true,
      sortOrder: index,
    })),
    bench: [{ participantId: `${prefix}6`, sortOrder: 0 }],
  },
});

test("tactics panel edits only the managed side and saves through the game formation API", async () => {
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
  const { TeamGameTacticsPanel } =
    await import("../packages/frontend/src/teams/TeamGameTacticsPanel.js");

  const puts: Array<{ path: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/tactics"))
      return json({
        game: { id: "g1", kind: "CHALLENGE", format: "FIVE_V_FIVE", status: "CONFIRMED" },
        editable: { HOME: true, AWAY: false },
        sides: { HOME: side("h"), AWAY: side("a") },
      });
    if (init?.method === "PUT") {
      puts.push({ path: url.pathname, body: JSON.parse(String(init.body)) });
      return json({ id: "new" });
    }
    return json({});
  }) as typeof fetch;

  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(TeamGameTacticsPanel, { gameId: "g1" }),
    ),
  );
  await rtl.waitFor(() => assert.ok(view.container.querySelector("[data-side=HOME]")));
  const home = view.container.querySelector("[data-side=HOME]") as HTMLElement;
  const away = view.container.querySelector("[data-side=AWAY]") as HTMLElement;
  assert.ok(home.querySelector(".team-game-editor"), "managed side is editable");
  assert.ok(!away.querySelector(".team-game-editor"), "opponent side is read-only");
  assert.ok(away.textContent?.includes("view only"));

  const save = [...home.querySelectorAll("button")].find((b) => b.textContent === "Save draft");
  assert.ok(save);
  rtl.fireEvent.click(save);
  await rtl.waitFor(() => assert.equal(puts.length, 1));
  assert.equal(puts[0]?.path, "/api/v1/teams/games/g1/sides/HOME/formation");
  assert.equal(puts[0]?.body.published, false);
  assert.deepEqual(puts[0]?.body.bench, ["h6"]);
  rtl.cleanup();
});
