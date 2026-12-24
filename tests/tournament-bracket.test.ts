import { t } from "./helpers/english-teams.js";
import assert from "node:assert/strict";
import test from "node:test";
import type { TournamentDetail, TournamentMatch } from "@hooma/contracts/tournaments";
import {
  bracketLayout,
  clampScale,
  fitScale,
  matchKind,
  sideText,
  totalRoundsOf,
  type Entries,
} from "../packages/frontend/src/tournaments/tournament-bracket.ts";
import {
  readFixtureReturn,
  readReturnState,
} from "../packages/frontend/src/tournaments/tournament-navigation.ts";

type Entry = TournamentDetail["entries"][number];

function entry(id: string, name: string | null): Entry {
  return {
    id,
    team: name === null ? null : { id: `team-${id}`, name, badgeUrl: null },
    status: "ACCEPTED",
    seed: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    canWithdraw: false,
    canCoach: false,
  };
}

function match(
  round: number,
  position: number,
  overrides: Partial<TournamentMatch> = {},
): TournamentMatch {
  return {
    id: `m-${round}-${position}`,
    round,
    position,
    homeEntryId: null,
    awayEntryId: null,
    scheduledAt: null,
    venueLabel: null,
    homeScore: null,
    awayScore: null,
    homePenalties: null,
    awayPenalties: null,
    winnerEntryId: null,
    completedAt: null,
    resultRevisions: 0,
    ...overrides,
  };
}

function entriesOf(list: Entry[]): Entries {
  return new Map(list.map((item) => [item.id, item]));
}

// A four-team knockout: semi-finals 1 and 2, then the final. Semi-final 1 is played; semi-final 2 is not.
const four = [
  entry("a", "Carthage FC"),
  entry("b", "Sfax United"),
  entry("c", "La Marsa SC"),
  entry("d", "Tunis North"),
];
const fourMatches: TournamentMatch[] = [
  match(1, 1, {
    homeEntryId: "a",
    awayEntryId: "b",
    homeScore: 2,
    awayScore: 1,
    winnerEntryId: "a",
    completedAt: "2026-12-10T18:00:00.000Z",
  }),
  match(1, 2, { homeEntryId: "c", awayEntryId: "d" }),
  match(2, 1),
];

test("a winner of (round, n) feeds (round + 1, ceil(n / 2)), home when n is odd", () => {
  const layout = bracketLayout(fourMatches);
  assert.equal(layout.cards.length, 3);
  // The final is centred between its two semi-finals.
  const top = (round: number, position: number) =>
    layout.cards.find((card) => card.match.round === round && card.match.position === position)!.y;
  assert.equal(top(2, 1), (top(1, 1) + top(1, 2)) / 2);
  assert.equal(layout.links.length, 2);
});

test("the connector confirms only a recorded winner occupying its canonical slot", () => {
  const layout = bracketLayout([...fourMatches.slice(0, 2), match(2, 1, { homeEntryId: "a" })]);
  const confirmed = layout.links.filter((link) => link.confirmed).map((link) => link.key);
  assert.deepEqual(confirmed, ["1:1->2:1"]);
  assert.deepEqual(
    layout.links.filter((link) => !link.confirmed).map((link) => link.key),
    ["1:2->2:1"],
  );
  assert.ok(bracketLayout(fourMatches).links.every((link) => !link.confirmed));
  assert.ok(
    bracketLayout([...fourMatches.slice(0, 2), match(2, 1, { awayEntryId: "a" })]).links.every(
      (link) => !link.confirmed,
    ),
  );
});

test("an unresolved slot names where its team will come from, never an invented team", () => {
  const names = entriesOf(four);
  const final = fourMatches[2]!;
  assert.deepEqual(sideText(t, final, "home", names, 2), {
    name: null,
    placeholder: "Winner of Semifinals 1",
  });
  assert.deepEqual(sideText(t, final, "away", names, 2), {
    name: null,
    placeholder: "Winner of Semifinals 2",
  });
});

test("a first-round bye is advanced, not played, and has no score", () => {
  // Five teams: eight slots with three byes for the top seeds.
  const teams = ["a", "b", "c", "d", "e"].map((id) => entry(id, `Team ${id}`));
  const byeMatch = match(1, 1, {
    homeEntryId: "a",
    awayEntryId: null,
    winnerEntryId: "a",
    completedAt: "2026-12-10T10:00:00.000Z",
  });
  assert.equal(matchKind(byeMatch), "bye");
  const played = match(1, 2, {
    homeEntryId: "b",
    awayEntryId: "c",
    homeScore: 0,
    awayScore: 0,
    homePenalties: 4,
    awayPenalties: 3,
    winnerEntryId: "b",
    completedAt: "2026-12-10T11:00:00.000Z",
  });
  assert.equal(matchKind(played), "played");
  assert.equal(matchKind(match(1, 3, { homeEntryId: "d", awayEntryId: "e" })), "ready");
  assert.equal(matchKind(match(2, 1)), "awaiting");
  assert.equal(totalRoundsOf([byeMatch, played]), 1);
  const names = entriesOf(teams);
  assert.deepEqual(sideText(t, byeMatch, "away", names, 3), { name: null, placeholder: "Bye" });
});

test("the connecting lines of a larger draw follow the same topology in every round", () => {
  const eight = Array.from({ length: 4 }, (_, index) =>
    match(1, index + 1, { homeEntryId: "x", awayEntryId: "y" }),
  );
  const quarters = eight;
  const layout = bracketLayout([...quarters, match(2, 1), match(2, 2), match(3, 1)]);
  const keys = layout.links.map((link) => link.key).sort();
  assert.deepEqual(keys, ["1:1->2:1", "1:2->2:1", "1:3->2:2", "1:4->2:2", "2:1->3:1", "2:2->3:1"]);
  assert.ok(layout.width > 0 && layout.height > 0);
});

test("zoom and fit stay within the readable range", () => {
  assert.equal(clampScale(0.05), 0.12);
  assert.equal(clampScale(3), 1.6);
  assert.equal(fitScale(160, 320), 1);
  assert.equal(fitScale(352, 320), 320 / 352);
  // A large draw does not shrink below the readable minimum; it scrolls inside the viewport instead.
  assert.equal(fitScale(900, 320), 320 / 900);
  assert.equal(fitScale(100, 320, 800, 400), 0.5);
  assert.equal(fitScale(9000, 320), 0.12);
  assert.equal(fitScale(0, 320), 1);
});

test("router state is untrusted: only valid tournament return fields are read", () => {
  assert.deepEqual(
    readReturnState({ tab: "bracket", round: 2, scrollY: 340, focus: "full-bracket" }),
    {
      tab: "bracket",
      round: 2,
      scrollY: 340,
      focus: "full-bracket",
    },
  );
  assert.deepEqual(
    readReturnState({ tab: "unknown", round: -1, scrollY: Number.NaN, focus: "x" }),
    {},
  );
  assert.deepEqual(readReturnState(null), {});
  assert.equal(readFixtureReturn({ returnTo: "https://example.test/x" }), null);
  assert.deepEqual(
    readFixtureReturn({ returnTo: "/tournaments/t1/bracket", returnState: { round: 1 } }),
    { returnTo: "/tournaments/t1/bracket", returnState: { round: 1 } },
  );
});

test("client feeder lookups invert the server's advancement rule for every slot", async () => {
  const { knockoutAdvancement, knockoutFeeder } = await import("@hooma/contracts/tournaments");
  const { advancementSlot } =
    await import("../apps/api/src/modules/tournaments/domain/knockout-bracket.js");
  const total = 4;
  for (let round = 1; round < total; round += 1) {
    for (let position = 1; position <= 2 ** (total - round); position += 1) {
      const next = knockoutAdvancement(round, position, total);
      assert.deepEqual(next, advancementSlot(round, position, total));
      assert.ok(next);
      assert.deepEqual(knockoutFeeder(next.round, next.position, next.side), { round, position });
    }
  }
});

test("a 64-team draw fits as a complete overview", () => {
  // 32 first-round slots: the fit scale must show the whole diagram in a phone-height viewport.
  const scale = fitScale(6 * 172, 286, 32 * 96 + 30, 480);
  assert.ok(scale >= 0.12 && scale < 0.2, String(scale));
  assert.ok((32 * 96 + 30) * scale <= 480 + 1);
});
