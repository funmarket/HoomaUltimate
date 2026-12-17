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

const game = {
  id: "game-1",
  challengeId: "ch-1",
  status: "CONFIRMED",
  scheduledAt: "2026-06-01T18:00:00.000Z",
  endsAt: null,
  placeId: "place-1",
  venueName: null,
  address: null,
  place: { id: "place-1", name: "Northside Pitch", address: "1 Main", city: null, houma: null },
  homeTeam: { id: "t-a", name: "Alpha FC" },
  awayTeam: { id: "t-b", name: "Beta United" },
  challenge: { id: "ch-1", status: "ACCEPTED", message: "Friendly?" },
};

async function setup() {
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
  const router = await import("react-router-dom");
  const frontend = await import("@hooma/frontend");
  return { React, rtl, router, frontend };
}

function mount(
  ctx: Awaited<ReturnType<typeof setup>>,
  entry: string,
  routes: Array<[string, unknown]>,
) {
  const { React, rtl, router, frontend } = ctx;
  return rtl.render(
    React.createElement(
      frontend.HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(
        router.MemoryRouter,
        { initialEntries: [entry] },
        React.createElement(
          router.Routes,
          null,
          ...routes.map(([path, element]) =>
            React.createElement(router.Route, { key: path, path, element: element as never }),
          ),
        ),
      ),
    ),
  );
}

test("the saved match opens read-only for either coach, never creates a game, and handles failure, denial and messages", async () => {
  const ctx = await setup();
  const { React, rtl, frontend } = ctx;
  const original = globalThis.fetch;
  const calls: string[] = [];
  let gameMode: "ok" | "fail" | "denied" = "ok";
  let hasSpectatorAccess = false;
  let messagesMode: "ok" | "denied" | "fail" | "hold" = "ok";
  let releaseHold: (() => void) | null = null;
  let refreshFails = false;
  let ch3Reads = 0;
  let sendFails = true;
  const thread: Array<{ id: string; body: string; author: unknown }> = [];
  globalThis.fetch = async (input, init) => {
    const { pathname } = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push(`${method} ${pathname}`);
    if (pathname.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (pathname === "/api/public/v1/auth/session")
      return json({ id: "coach", presentation: { username: "c", displayName: "C" } });
    if (pathname === "/api/v1/teams/games/game-1") {
      if (gameMode === "fail") return json({ error: { message: "Down" } }, 503);
      if (gameMode === "denied") return json({ error: { message: "nope" } }, 404);
      return json(game);
    }
    if (pathname === "/api/v1/teams/games/discover/game-1")
      return hasSpectatorAccess
        ? json({
            id: "game-1",
            status: "COMPLETED",
            format: "FIVE_V_FIVE",
            scheduledAt: null,
            homeTeam: { id: "t-a", name: "Alpha FC" },
            awayTeam: { id: "t-b", name: "Beta United" },
            place: null,
            officialScore: { homeScore: 2, awayScore: 1 },
          })
        : json({ error: { message: "nope" } }, 404);
    if (pathname === "/api/v1/teams/challenges/ch-1/messages") {
      if (messagesMode === "denied") return json({ error: { message: "nope" } }, 404);
      if (method === "GET" && messagesMode === "fail")
        return json({ error: { message: "Conversation down" } }, 503);
      if (method === "GET" && messagesMode === "hold")
        await new Promise<void>((resolve) => (releaseHold = resolve));
      if (method === "GET" && refreshFails && thread.length)
        return json({ error: { message: "Refresh down" } }, 503);
      if (method === "POST") {
        if (sendFails) return json({ error: { message: "Send failed" } }, 500);
        thread.push({
          id: `m${thread.length + 1}`,
          body: JSON.parse(String(init?.body)).body,
          author: null,
        });
        return json(thread[0], 201);
      }
      return json(thread);
    }
    if (pathname === "/api/v1/teams/challenges/ch-1")
      return json({
        id: "ch-1",
        status: "ACCEPTED",
        proposedAt: null,
        challengerTeam: { id: "t-a", name: "Alpha FC" },
        challengedTeam: { id: "t-b", name: "Beta United" },
        game: { id: "game-1" },
      });
    if (pathname === "/api/v1/teams/challenges/ch-3") {
      ch3Reads += 1;
      return json({
        id: "ch-3",
        status: "ACCEPTED",
        proposedAt: null,
        challengerTeam: { id: "t-a", name: "Alpha FC" },
        challengedTeam: { id: "t-b", name: "Beta United" },
        game: ch3Reads > 1 ? { id: "game-1" } : null,
      });
    }
    if (pathname === "/api/v1/teams/challenges/ch-2")
      return json({
        id: "ch-2",
        status: "PENDING",
        proposedAt: null,
        challengerTeam: { id: "t-a", name: "Alpha FC" },
        challengedTeam: { id: "t-b", name: "Beta United" },
        game: null,
      });
    return json({ error: { message: `Unexpected ${method} ${pathname}` } }, 500);
  };
  try {
    const gameRoute: [string, unknown] = [
      "/teams/games/:gameId",
      React.createElement(function Game() {
        const { gameId } = ctx.router.useParams();
        return React.createElement(frontend.TeamGamePage, { gameId: gameId! });
      }),
    ];
    const challengeRoute: [string, unknown] = [
      "/teams/challenges/:challengeId",
      React.createElement(function Challenge() {
        const { challengeId } = ctx.router.useParams();
        return React.createElement(frontend.TeamChallengePage, { challengeId: challengeId! });
      }),
    ];

    // Ready: same saved match, venue and both Teams; reload is read-only.
    let view = mount(ctx, "/teams/games/game-1", [gameRoute]);
    await view.findByText("Northside Pitch");
    assert.ok(view.getByText(/Alpha FC/));
    assert.ok(view.getByText(/Beta United/));
    assert.ok(view.container.querySelector('a[href="/pitch/place-1"]'));
    rtl.cleanup();
    view = mount(ctx, "/teams/games/game-1", [gameRoute]);
    await view.findByText("Northside Pitch");
    assert.ok(calls.every((call) => call.startsWith("GET ") || call.includes("/messages")));
    assert.equal(calls.filter((call) => call.startsWith("POST ")).length, 0);

    // Failed send keeps the draft; a later send appends the message.
    const box = (await view.findByLabelText("Message")) as HTMLTextAreaElement;
    rtl.fireEvent.change(box, { target: { value: "Kickoff at 6" } });
    rtl.fireEvent.click(view.getByText("Send"));
    await view.findByText("Send failed");
    assert.equal(box.value, "Kickoff at 6");
    sendFails = false;
    rtl.fireEvent.click(view.getByText("Send"));
    await view.findByText("Kickoff at 6");
    rtl.cleanup();

    // Fail closed: no composer while access is unconfirmed or the read failed; retry restores it.
    messagesMode = "hold";
    view = mount(ctx, "/teams/games/game-1", [gameRoute]);
    await view.findByText("Checking access…");
    assert.ok(!view.queryByLabelText("Message"));
    // The page shows "Checking access…" before its read is issued; release only once it is held.
    await rtl.waitFor(() => assert.ok(releaseHold));
    messagesMode = "ok";
    releaseHold!();
    await view.findByLabelText("Message");
    rtl.cleanup();
    messagesMode = "fail";
    view = mount(ctx, "/teams/games/game-1", [gameRoute]);
    await view.findByText("Conversation down");
    assert.ok(!view.queryByLabelText("Message"));
    messagesMode = "ok";
    rtl.fireEvent.click(view.getByText("Try again"));
    await view.findByLabelText("Message");
    // A confirmed send stays confirmed when the follow-up refresh fails.
    refreshFails = true;
    const postsBefore = calls.filter((call) => call.startsWith("POST ")).length;
    rtl.fireEvent.change(view.getByLabelText("Message"), { target: { value: "Second note" } });
    const sendButton = view.getByText("Send");
    rtl.fireEvent.click(sendButton);
    rtl.fireEvent.click(sendButton); // same-tick double submit must not post twice
    assert.ok((view.getByLabelText("Message") as HTMLTextAreaElement).disabled);
    await view.findByText("Message sent.");
    assert.equal(calls.filter((call) => call.startsWith("POST ")).length, postsBefore + 1);
    await view.findByText(/could not be refreshed/);
    assert.ok(view.getByLabelText("Message"));
    refreshFails = false;
    rtl.fireEvent.click(view.getByText("Refresh"));
    await view.findByText("Second note");
    rtl.cleanup();

    // A coach denied coordination still sees the match, without the panel.
    messagesMode = "denied";
    view = mount(ctx, "/teams/games/game-1", [gameRoute]);
    await view.findByText("Northside Pitch");
    await rtl.waitFor(() => assert.ok(!view.queryByText("Leader coordination")));
    rtl.cleanup();

    // Failed read is an error with retry, never an empty match; denied reads say not available.
    gameMode = "fail";
    view = mount(ctx, "/teams/games/game-1", [gameRoute]);
    await view.findByText("Down");
    gameMode = "ok";
    rtl.fireEvent.click(view.getByText("Try again"));
    await view.findByText("Northside Pitch");
    rtl.cleanup();
    gameMode = "denied";
    view = mount(ctx, "/teams/games/game-1", [gameRoute]);
    await view.findByText(/not available to your account/);
    rtl.cleanup();
    hasSpectatorAccess = true;
    const spectatorCalls = calls.length;
    view = mount(ctx, "/teams/games/game-1", [gameRoute]);
    await view.findByText("2 : 1");
    assert.ok(view.getByText(/Alpha FC/));
    assert.equal(view.queryByText("Open Referee Board"), null);
    assert.equal(view.queryByLabelText("Message"), null);
    assert.deepEqual(
      calls.slice(spectatorCalls).filter((path) => path.includes("/api/v1/")),
      ["GET /api/v1/teams/games/game-1", "GET /api/v1/teams/games/discover/game-1"],
    );
    hasSpectatorAccess = false;

    rtl.cleanup();
    gameMode = "ok";

    // Challenge links: accepted opens the saved match; pending shows a summary only.
    view = mount(ctx, "/teams/challenges/ch-1", [gameRoute, challengeRoute]);
    await view.findByText("Northside Pitch");
    rtl.cleanup();
    view = mount(ctx, "/teams/challenges/ch-3", [gameRoute, challengeRoute]);
    await view.findByText(/saved match is not available yet/);
    rtl.fireEvent.click(view.getByText("Try again"));
    await view.findByText("Northside Pitch");
    rtl.cleanup();
    view = mount(ctx, "/teams/challenges/ch-2", [gameRoute, challengeRoute]);
    await view.findByText(/A match opens here once this challenge is accepted/);
  } finally {
    globalThis.fetch = original;
    rtl.cleanup();
  }
});
