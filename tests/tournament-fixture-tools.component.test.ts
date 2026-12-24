import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

type Venue = Record<string, unknown>;

const match = {
  id: "m1",
  round: 1,
  position: 1,
  homeEntryId: "e1",
  awayEntryId: "e2",
  scheduledAt: null as string | null,
  venueLabel: null as string | null,
  venue: undefined as Venue | undefined,
  homeScore: null as number | null,
  awayScore: null as number | null,
  homePenalties: null as number | null,
  awayPenalties: null as number | null,
  winnerEntryId: null,
  advancementMethod: null,
  completedAt: null,
  resultRevisions: 0,
};
const home = { id: "t1", name: "Marsa", badgeUrl: null };
const away = { id: "t2", name: "Sfax", badgeUrl: null };

const { React, rtl } = await openFlowDom((url) =>
  url.includes("/communities") ? { items: [], nextCursor: null } : [],
);
const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
const { TournamentFixtureComposer } =
  await import("../packages/frontend/src/tournaments/TournamentFixtureComposer.js");
const { TournamentResultForm } =
  await import("../packages/frontend/src/tournaments/TournamentResultForm.js");
const { TournamentStandings } =
  await import("../packages/frontend/src/tournaments/TournamentStandings.js");
const { click, change, submit } = rtl.fireEvent;
afterEach(() => rtl.cleanup());

function openComposer(saved: Partial<typeof match>) {
  const sent: unknown[][] = [];
  let closed = 0;
  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(TournamentFixtureComposer, {
        match: { ...match, ...saved } as never,
        busy: false,
        error: "",
        onClose: () => closed++,
        onSave: (...values: unknown[]) => {
          sent.push(values);
          return Promise.resolve(true);
        },
      }),
    ),
  );
  const save = () => submit(view.container.querySelector("form")!);
  return { view, sent, save, closed: () => closed };
}

const address = { kind: "ADDRESS", address: "Rue 1, La Marsa", name: "Stade" };
/** Yesterday evening, as the device writes it. */
const past = new Date(Date.now() - 86_400_000).toISOString().slice(0, 16) + ":00.000Z";

test("a new fixture sends the place and kick-off that were chosen", async () => {
  const { view, sent, save } = openComposer({});
  change(await view.findByLabelText("Address"), { target: { value: "Rue 1, La Marsa" } });
  click(view.getByRole("button", { name: "Next" }));
  click(view.getByRole("button", { name: /^Tomorrow/ }));
  click(view.getByRole("button", { name: "20:00" }));
  save();
  assert.equal(sent.length, 1);
  assert.match(String(sent[0]![0]), /^\d{4}-\d{2}-\d{2}T20:00$/);
  assert.deepEqual(sent[0]![1], { kind: "ADDRESS", address: "Rue 1, La Marsa" });
  assert.equal(view.queryByText("Match duration"), null, "a fixture has no length to choose");
});

test("only what changed is sent, and a kick-off already past does not block it", async () => {
  const { view, sent, save } = openComposer({
    scheduledAt: past,
    venueLabel: "Stade",
    venue: address,
  });
  const field = await view.findByLabelText<HTMLInputElement>("Address");
  assert.equal(field.value, "Rue 1, La Marsa");
  change(field, { target: { value: "Rue 2, Tunis" } });
  assert.equal(view.container.querySelector("input:invalid"), null);
  save();
  assert.deepEqual(sent, [
    [undefined, { kind: "ADDRESS", address: "Rue 2, Tunis", name: "Stade" }],
  ]);
});

test("saving an untouched fixture closes it without a request", async () => {
  const { sent, save, closed } = openComposer({
    scheduledAt: past,
    venueLabel: "Stade",
    venue: address,
  });
  save();
  assert.deepEqual(sent, []);
  assert.equal(closed(), 1);
});

test("a saved pitch or HOOMA survives a list that no longer holds it", () => {
  for (const venue of [
    { kind: "PITCH", placeId: "p1", name: "Terrain Bardo" },
    { kind: "COMMUNITY", communityId: "c1", name: "El Aouina" },
  ]) {
    const { view, sent, save } = openComposer({ venueLabel: venue.name, venue });
    assert.ok(view.getByText(venue.name));
    save();
    assert.deepEqual(sent, []);
    rtl.cleanup();
  }
});

test("Decide later takes a saved place off the fixture", () => {
  const { view, sent, save } = openComposer({ venueLabel: "Stade", venue: address });
  click(view.getByRole("button", { name: "Decide later" }));
  assert.match(view.container.textContent!, /Location later/);
  save();
  assert.deepEqual(sent, [[undefined, null]]);
});

function openResult(
  saved: Partial<typeof match>,
  options: { league?: boolean; correcting?: boolean },
) {
  const sent: unknown[][] = [];
  const view = rtl.render(
    React.createElement(TournamentResultForm, {
      match: { ...match, ...saved } as never,
      home,
      away,
      league: options.league ?? false,
      correcting: options.correcting ?? false,
      busy: false,
      error: "",
      onSave: (...values: unknown[]) => {
        sent.push(values);
        return Promise.resolve(true);
      },
    }),
  );
  const tap = (name: string, times = 1) => {
    for (let i = 0; i < times; i++) click(view.getByRole("button", { name }));
  };
  return { view, sent, tap };
}

test("score buttons record a result; a knockout draw needs a penalty winner", () => {
  const { view, sent, tap } = openResult({}, {});
  tap("Marsa −");
  tap("Marsa +", 2);
  tap("Sfax +");
  assert.equal(view.queryByText("Penalties"), null);
  tap("Sfax +");
  const record = view.getByRole<HTMLButtonElement>("button", { name: "Record result" });
  assert.ok(view.getByText("Penalties"));
  assert.ok(record.disabled);
  tap("Marsa penalties +", 5);
  tap("Sfax penalties +", 5);
  assert.ok(record.disabled, "level penalties have no winner");
  tap("Sfax penalties −");
  assert.ok(!record.disabled);
  submit(view.container.querySelector("form")!);
  assert.deepEqual(sent, [[[2, 2, 5, 4], null]]);
});

test("a league draw is a result, and a correction needs a change and a reason", () => {
  const { view, sent, tap } = openResult(
    { homeScore: 1, awayScore: 0 },
    { league: true, correcting: true },
  );
  const save = view.getByRole<HTMLButtonElement>("button", { name: "Save correction" });
  change(view.getByRole("textbox", { name: "Reason for the correction" }), {
    target: { value: "Late goal" },
  });
  assert.ok(save.disabled);
  tap("Sfax +");
  assert.ok(!save.disabled);
  submit(view.container.querySelector("form")!);
  assert.deepEqual(sent, [[[1, 1, null, null], "Late goal"]]);
});

test("the League table keeps every figure under one header and marks only a sole leader", () => {
  const row = (entryId: string, rank: number, points: number) => ({
    entryId,
    rank,
    played: 3,
    won: 2,
    drawn: 1,
    lost: 0,
    goalsFor: 5,
    goalsAgainst: 2,
    goalDifference: 3,
    points,
  });
  const entries = ["a", "b", "c"].map((id) => ({
    id,
    team: { id, name: `Team ${id}`, badgeUrl: null },
  }));
  const table = (ranks: number[]) =>
    rtl.render(
      React.createElement(TournamentStandings, {
        standings: ranks.map((rank, i) => row("abc"[i]!, rank, 7 - i)),
        entries: entries as never,
      }),
    );
  const led = table([1, 2, 2]);
  const rows = led.container.querySelectorAll("li");
  assert.equal(rows.length, 3);
  assert.equal(led.container.querySelectorAll("[data-leader]").length, 1);
  assert.match(rows[0]!.textContent!, /Played\s*3.*Won\s*2.*Drawn\s*1.*Lost\s*0/);
  assert.match(rows[0]!.textContent!, /Goal difference\s*\+3.*Points\s*7/);
  assert.match(rows[1]!.textContent!, /^=2/);
  rtl.cleanup();
  assert.equal(table([1, 1, 3]).container.querySelectorAll("[data-leader]").length, 0);
});
