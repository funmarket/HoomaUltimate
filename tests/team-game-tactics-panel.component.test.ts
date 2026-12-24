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
  user: {
    id: `u-${id}`,
    presentation: {
      displayName: name,
      username: name.toLowerCase(),
      photoUrl: id === "h1" || id === "a1" ? `/media/${id}.jpg` : null,
    },
  },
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
  const posts: string[] = [];
  let checkedIn = false;
  let reads = 0;
  let format = "FIVE_V_FIVE";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/v1/teams/games/g1/check-ins")
      return json({
        opensAt: "2026-06-01T12:00:00.000Z",
        open: true,
        eligible: true,
        checkedIn,
        checkedInUserIds: checkedIn ? ["u-h1"] : [],
      });
    if (url.pathname === "/api/v1/teams/games/g1/check-in" && init?.method === "POST") {
      posts.push(`${url.pathname} ${String(init.body)}`);
      checkedIn = true;
      return json({ checkedIn: true, checkedInAt: "2026-06-01T17:00:00.000Z" });
    }
    if (url.pathname === "/api/v1/teams/games/g1/schedule-proposals")
      return json({
        proposals: [
          {
            id: "p1",
            gameId: "g1",
            proposedByTeamId: "t-a",
            startsAt: "2026-06-02T18:00:00.000Z",
            endsAt: "2026-06-02T19:00:00.000Z",
            venueName: null,
            address: null,
            status: "PENDING",
            createdAt: "2026-06-01T10:00:00.000Z",
          },
        ],
      });
    if (url.pathname === "/api/v1/teams/games/g1/schedule-proposals/p1/accept") {
      posts.push(url.pathname);
      return json({ id: "p1", status: "ACCEPTED" });
    }
    if (url.pathname === "/api/v1/teams/t-h/control")
      return json({
        players: [
          {
            id: "x",
            userId: "u-new",
            joinedAt: "",
            user: { presentation: { displayName: "Newcomer", username: "n" } },
          },
        ],
      });
    if (
      url.pathname === "/api/v1/teams/games/g1/sides/HOME/participants" &&
      init?.method === "POST"
    ) {
      posts.push(`${url.pathname} ${String(init.body)}`);
      return json({});
    }
    if (url.pathname.endsWith("/tactics")) {
      reads += 1;
      return json({
        game: {
          id: "g1",
          kind: "CHALLENGE",
          format,
          status: "CONFIRMED",
          homeTeamId: "t-h",
          awayTeamId: "t-a",
        },
        editable: { HOME: true, AWAY: false },
        sides: { HOME: side("h"), AWAY: side("a") },
      });
    }
    if (url.pathname.endsWith("/guest-invites")) return json([]);
    if (url.pathname === "/api/v1/teams/games/g1/format" && init?.method === "PUT") {
      format = JSON.parse(String(init.body)).format;
      return json({ format });
    }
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
  assert.ok(home.querySelector("select"), "managed side is editable");
  assert.ok(!away.querySelector("select, input, button"), "opponent side is read-only");
  assert.ok(away.textContent?.includes("view only"));

  // Both sides keep the Team stadium: profile photos on the pitch, and the managed side
  // changes its players on the pitch itself.
  for (const [board, id] of [
    [home, "h1"],
    [away, "a1"],
  ] as const) {
    const pitch = board.querySelector(".formation-pitch--artwork") as HTMLElement;
    assert.equal(pitch.querySelectorAll(".formation-slot--game").length, 5);
    assert.match(pitch.querySelector("img")?.getAttribute("src") ?? "", new RegExp(`${id}\\.jpg`));
  }
  assert.equal(home.querySelectorAll(".formation-pitch--artwork select").length, 5);
  // One control per position: the player is named once and picked from that same spot.
  for (const slot of home.querySelectorAll(".formation-slot--game")) {
    assert.equal(slot.querySelectorAll("button, select").length, 1);
    assert.ok(slot.querySelector("select.formation-slot__picker"));
  }
  const save = [...home.querySelectorAll("button")].find((b) => b.textContent === "Save draft");
  assert.ok(save);
  rtl.fireEvent.click(save);
  await rtl.waitFor(() => assert.equal(puts.length, 1));
  assert.equal(puts[0]?.path, "/api/v1/teams/games/g1/sides/HOME/formation");
  assert.equal(puts[0]?.body.published, false);
  assert.deepEqual(puts[0]?.body.bench, ["h6"]);

  // Shape, bench and roles reach the same save; publishing needs every starter.
  // A save reads the saved plan back before the next change.
  await view.findByText("Draft saved.");
  await rtl.waitFor(() => assert.equal(reads, 2));
  await rtl.act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  rtl.fireEvent.change(rtl.within(home).getByLabelText("Formation"), {
    target: { value: "1-2-1" },
  });
  // Choosing a benched player on the pitch brings that player on and off the bench.
  rtl.fireEvent.change(rtl.within(home).getByLabelText("Role of starter 2"), {
    target: { value: "CB" },
  });
  const publish = rtl.within(home).getByText("Publish formation") as HTMLButtonElement;
  const second = rtl.within(home).getByLabelText("Starter 2");
  assert.ok(second.closest(".formation-pitch--artwork"), "players are chosen on the pitch");
  rtl.fireEvent.change(second, { target: { value: "" } });
  assert.ok(publish.disabled);
  rtl.fireEvent.change(second, { target: { value: "h6" } });
  rtl.fireEvent.click(publish);
  await rtl.waitFor(() => assert.equal(puts.length, 2));
  assert.equal(puts[1]?.body.published, true);
  assert.equal(puts[1]?.body.formation, "1-2-1");
  assert.deepEqual(puts[1]?.body.bench, []);
  const saved = puts[1]?.body.slots as Array<{ participantId: string; position: string }>;
  assert.equal(saved[1]?.participantId, "h6");
  assert.equal(saved[1]?.position, "CB");

  // Matchday sections reuse the same panel: check-in, schedule answer, squad add.
  rtl.fireEvent.click(await view.findByText("Check in"));
  await view.findByText("You are checked in.");
  rtl.fireEvent.click(await view.findByText("Accept kickoff"));
  const addSelect = (await rtl.waitFor(() => {
    const el = rtl.within(home).getByLabelText("Add player");
    assert.ok(el.querySelector("option[value=u-new]"));
    return el;
  })) as HTMLSelectElement;
  rtl.fireEvent.change(addSelect, { target: { value: "u-new" } });
  rtl.fireEvent.click(view.getByText("Add to squad"));
  await rtl.waitFor(() => {
    assert.ok(posts.includes("/api/v1/teams/games/g1/check-in {}"));
    assert.ok(posts.includes("/api/v1/teams/games/g1/schedule-proposals/p1/accept"));
    assert.ok(posts.includes('/api/v1/teams/games/g1/sides/HOME/participants {"userId":"u-new"}'));
  });

  // Another match size reshapes the managed board and keeps an unsaved choice.
  rtl.fireEvent.change(rtl.within(home).getByLabelText("Starter 1"), { target: { value: "" } });
  rtl.fireEvent.change(rtl.within(home).getByLabelText("Match size"), {
    target: { value: "SIX_V_SIX" },
  });
  await rtl.waitFor(() =>
    assert.equal(home.querySelectorAll(".formation-pitch--artwork select").length, 6),
  );
  assert.equal(format, "SIX_V_SIX");
  assert.equal((rtl.within(home).getByLabelText("Starter 1") as HTMLSelectElement).value, "");
  assert.equal((rtl.within(home).getByLabelText("Starter 2") as HTMLSelectElement).value, "h6");
  assert.equal((rtl.within(home).getByLabelText("Formation") as HTMLSelectElement).value, "2-2-1");
  // The picker is Play's own list, by the same names; the match keeps its custom layout too.
  rtl.fireEvent.change(rtl.within(home).getByLabelText("Match size"), {
    target: { value: "SEVEN_V_SEVEN" },
  });
  await rtl.waitFor(() =>
    assert.equal(home.querySelectorAll(".formation-pitch--artwork select").length, 7),
  );
  const shapes = rtl.within(home).getByLabelText("Formation") as HTMLSelectElement;
  assert.deepEqual(
    [...shapes.options].map((option) => option.text),
    ["Classic 3 - 1 - 2", "2 - 3 - 1", "3 - 2 - 1", "2 - 2 - 2", "Custom"],
  );
  assert.equal(shapes.value, "3-1-2");
  // Neighbours in a line share its width, so a name can never run into the next one.
  const spots = [...home.querySelectorAll<HTMLElement>(".formation-slot--game")].map((slot) => ({
    x: Number.parseFloat(slot.style.left),
    y: Number.parseFloat(slot.style.top),
    room: Number.parseFloat(slot.style.maxWidth),
  }));
  let neighbours = 0;
  for (const spot of spots)
    for (const other of spots) {
      if (other === spot || other.x === spot.x || Math.abs(other.y - spot.y) >= 12) continue;
      neighbours += 1;
      assert.ok(
        spot.room <= Math.abs(other.x - spot.x) + 0.001,
        `${spot.x},${spot.y}: ${spot.room}`,
      );
    }
  assert.ok(neighbours > 0);
  rtl.cleanup();
});
