import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { JSDOM } from "jsdom";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const draft = { starterUserIds: ["own-player"], benchUserIds: [] };
const otherSaved = { starterUserIds: ["reserve"], benchUserIds: [] };

async function form(
  t: TestContext,
  refusal: { code: string; status: number; details?: object },
  readBack: typeof draft | null = null,
) {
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
  const { createTournamentsApi } = await import("../packages/frontend/src/tournaments/api");
  const { TournamentLineupFreeze } =
    await import("../packages/frontend/src/tournaments/TournamentLineupFreeze");
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    rtl.cleanup();
    dom.window.close();
  });
  let writes = 0;
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path === "/api/v1/teams/own-team/control") {
      return json({
        players: [
          { userId: "own-player", user: { presentation: { displayName: "Amina" } } },
          { userId: "reserve", user: { presentation: { displayName: "Nour" } } },
        ],
      });
    }
    assert.equal(path, "/api/v1/tournaments/cup/matches/match/lineup/own-side");
    if (init?.method === "PUT") {
      writes += 1;
      assert.deepEqual(JSON.parse(String(init.body)), draft);
      return json(
        {
          error: {
            code: refusal.code,
            message: "Generic server refusal",
            details: refusal.details,
          },
        },
        refusal.status,
      );
    }
    return json(writes ? readBack : null);
  };
  const view = rtl.render(
    React.createElement(TournamentLineupFreeze, {
      api: createTournamentsApi({ baseUrl: "http://api.test" }),
      tournamentId: "cup",
      matchId: "match",
      entryId: "own-side",
      teamId: "own-team",
      teamName: "Own Team",
    }),
  );
  // The panel starts closed, so opening it is the first step.
  assert.equal(view.queryByRole("button", { name: "Save lineup" }), null);
  await view.findByText("Amina");
  const toggle = view.getByRole("button", { name: /^Lineup · Own Team/ });
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  rtl.fireEvent.click(toggle);
  const starter = rtl.within(view.getByText("Amina").closest("li")!).getByRole("button", {
    name: "Starter",
  });
  rtl.fireEvent.click(starter);
  rtl.fireEvent.click(view.getByRole("button", { name: "Save lineup" }));
  return { view, starter, toggle, click: rtl.fireEvent.click };
}

test("an inactive selected player is named from the team's own roster and the draft stays editable", async (t) => {
  const { view, starter } = await form(t, {
    status: 400,
    code: "TOURNAMENT_LINEUP_INVALID",
    details: { ineligiblePlayerIds: ["own-player", "do-not-print-foreign-id"] },
  });
  const message = (await view.findByRole("alert")).textContent;
  assert.match(
    message ?? "",
    /Only active Team members.*Remove Amina.*choose an active replacement/i,
  );
  assert.doesNotMatch(message ?? "", /do-not-print-foreign-id/);
  assert.equal(starter.getAttribute("aria-pressed"), "true");
  assert.equal(view.queryByRole("button", { name: "Lineup saved" }), null);
});

test("an opposing-side conflict offers to remove only the matching selected own player", async (t) => {
  const { view, starter } = await form(t, {
    status: 409,
    code: "TOURNAMENT_LINEUP_OPPOSING_SIDE",
    details: { conflictingPlayerIds: ["own-player", "reserve", "do-not-print-foreign-id"] },
  });
  const message = (await view.findByRole("alert")).textContent;
  assert.match(message ?? "", /one side in this match.*Remove Amina/i);
  assert.doesNotMatch(message ?? "", /Nour|do-not-print-foreign-id/);
  assert.equal(starter.getAttribute("aria-pressed"), "true");
});

test("an already-frozen different lineup does not replace or certify the failed draft until requested", async (t) => {
  const { view, starter, click } = await form(
    t,
    { status: 409, code: "TOURNAMENT_LINEUP_FROZEN" },
    otherSaved,
  );
  const message = (await view.findByRole("alert")).textContent;
  assert.match(message ?? "", /can only be saved once/i);
  assert.equal(starter.getAttribute("aria-pressed"), "true");
  assert.equal(view.queryByRole("button", { name: "Lineup saved" }), null);
  click(view.getByRole("button", { name: "View saved lineup" }));
  await view.findByRole("button", { name: "Lineup saved" });
  assert.equal(view.queryByText("Amina"), null);
  assert.ok(view.getByText("Nour"));
});

test("an ambiguous save may report success only after the exact draft is read back", async (t) => {
  const { view } = await form(t, { status: 503, code: "TEMPORARY" }, draft);
  await view.findByRole("button", { name: "Lineup saved" });
  assert.equal(view.queryByRole("alert"), null);
});

test("a finished fixture explains the lock without losing the selected starter", async (t) => {
  const { view, starter } = await form(t, { status: 409, code: "TOURNAMENT_LINEUP_LOCKED" });
  const message = (await view.findByRole("alert")).textContent;
  assert.match(message ?? "", /before kickoff.*completed.*fixture/i);
  assert.equal(starter.getAttribute("aria-pressed"), "true");
  assert.equal(view.queryByRole("button", { name: "Lineup saved" }), null);
});

test("closing the panel hides it and keeps the unsaved selection", async (t) => {
  const { view, starter, toggle, click } = await form(t, {
    status: 409,
    code: "TOURNAMENT_LINEUP_OPPOSING_SIDE",
  });
  await view.findByRole("alert");
  click(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(view.queryByRole("button", { name: "Save lineup" }), null);
  assert.match(toggle.textContent ?? "", /1 starter · 0 on the bench/);
  click(toggle);
  assert.ok(view.getByRole("button", { name: "Save lineup" }));
  assert.equal(starter.getAttribute("aria-pressed"), "true");
});
