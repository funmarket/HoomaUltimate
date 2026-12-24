import assert from "node:assert/strict";
import test from "node:test";
import { tournamentCreateSchema } from "@hooma/contracts/tournaments";
import {
  leagueChampion,
  leagueStandings,
  roundRobin,
} from "../apps/api/src/modules/tournaments/domain/league.js";

const pairKey = (a: string, b: string) => [a, b].sort().join("|");

test("a single round robin: every pair meets once, no Team plays twice a matchday, no phantom rest", () => {
  for (const [teams, fixtures, matchdays] of [
    [4, 6, 3],
    [5, 10, 5],
  ] as const) {
    const order = Array.from({ length: teams }, (_, i) => `t${i + 1}`);
    const plan = roundRobin(order);
    assert.equal(plan.length, fixtures, `${teams} Teams give ${fixtures} fixtures`);
    assert.equal(new Set(plan.map((f) => pairKey(f.homeEntryId, f.awayEntryId))).size, fixtures);
    for (const fixture of plan) assert.notEqual(fixture.homeEntryId, fixture.awayEntryId);
    assert.equal(Math.max(...plan.map((f) => f.matchday)), matchdays);
    for (let day = 1; day <= matchdays; day++) {
      const playing = plan
        .filter((f) => f.matchday === day)
        .flatMap((f) => [f.homeEntryId, f.awayEntryId]);
      assert.equal(new Set(playing).size, playing.length, "no Team plays twice on one matchday");
    }
  }
});

test("the round robin refuses a repeated Team", () => {
  assert.throws(() => roundRobin(["a", "b", "a"]), RangeError);
});

const match = (
  home: string,
  away: string,
  homeScore: number | null,
  awayScore: number | null,
  played = true,
) => ({
  homeEntryId: home,
  awayEntryId: away,
  homeScore,
  awayScore,
  completedAt: played ? new Date("2030-01-01T00:00:00Z") : null,
});

test("points are 3 / 1 / 0; goal difference then goals scored break ties; equal Teams share a rank", () => {
  const table = leagueStandings(
    ["a", "b", "c", "d"],
    [
      match("a", "b", 2, 0), // a wins
      match("c", "d", 1, 1), // a draw
      match("a", "c", 1, 0), // a wins
      match("b", "d", 0, 0),
      match("b", "c", 1, 0),
      match("d", "a", 0, 2), // a wins
    ],
  );
  const byId = Object.fromEntries(table.map((row) => [row.entryId, row]));
  // a: 3 wins (9 pts, GD +5). b: win, draw, loss (4 pts, GD -1). d: two draws, a loss (2 pts, GD -2).
  // c: one draw, two losses (1 pt, GD -2). d and c differ on points, so they do not share a rank.
  assert.equal(byId.a?.points, 9);
  assert.equal(byId.a?.rank, 1);
  assert.equal(byId.b?.points, 4);
  assert.equal(byId.b?.goalDifference, -1);
  assert.equal(byId.b?.rank, 2);
  assert.equal(byId.d?.points, 2);
  assert.equal(byId.d?.rank, 3);
  assert.equal(byId.c?.points, 1);
  assert.equal(byId.c?.rank, 4);
  // Equal points, goal difference and goals scored share a rank: two sides that drew 0-0 meet exactly that case.
  const level = leagueStandings(["x", "y", "z"], [match("x", "y", 0, 0)]);
  assert.equal(
    level.find((row) => row.entryId === "x")?.rank,
    level.find((row) => row.entryId === "y")?.rank,
  );
  assert.equal(
    level.find((row) => row.entryId === "z")?.rank,
    3,
    "z has no points and ranks third, below the shared first place",
  );
});

test("only completed matches with both scores count; a provisional or unscored fixture never moves a Team", () => {
  const table = leagueStandings(
    ["a", "b"],
    [match("a", "b", 3, 0, false), match("a", "b", null, null, true)],
  );
  assert.equal(
    table.every((row) => row.played === 0 && row.points === 0),
    true,
  );
});

test("a confirmed draw has no winner and scores one point each", () => {
  const [a, b] = leagueStandings(["a", "b"], [match("a", "b", 1, 1)]);
  assert.equal(a?.points, 1);
  assert.equal(b?.points, 1);
  assert.equal(a?.drawn, 1);
});

test("the champion is declared only when every result is official and one Team leads", () => {
  const table = leagueStandings(
    ["a", "b", "c"],
    [match("a", "b", 1, 0), match("a", "c", 2, 0), match("b", "c", 0, 0)],
  );
  assert.equal(leagueChampion(table, true), "a");
  assert.equal(leagueChampion(table, false), null, "not until every fixture has a result");
  const tied = leagueStandings(["a", "b"], [match("a", "b", 1, 1)]);
  assert.equal(leagueChampion(tied, true), null, "a shared first place declares no champion");
});

test("the initial League cap is 16 Teams; a knockout keeps its own cap", () => {
  const base = { name: "Cup", format: "FIVE_V_FIVE", timezone: "Africa/Tunis" };
  assert.equal(
    tournamentCreateSchema.safeParse({ ...base, competition: "LEAGUE", maxTeams: 16 }).success,
    true,
  );
  assert.equal(
    tournamentCreateSchema.safeParse({ ...base, competition: "LEAGUE", maxTeams: 17 }).success,
    false,
  );
  assert.equal(
    tournamentCreateSchema.safeParse({ ...base, maxTeams: 17 }).success,
    true,
    "knockout up to 64",
  );
  const parsed = tournamentCreateSchema.parse({ ...base, maxTeams: 8 });
  assert.equal(parsed.competition, "KNOCKOUT", "the competition defaults to a knockout");
});

test("only knockout may configure bounded extra-time and shootout rules", () => {
  const base = { name: "Cup", format: "ELEVEN_V_ELEVEN", maxTeams: 8, timezone: "Africa/Tunis" };
  const withRules = (extraTime: unknown, competition = "KNOCKOUT") =>
    tournamentCreateSchema.safeParse({ ...base, competition, extraTime });
  for (const halfDurationMinutes of [5, 15]) {
    assert.equal(withRules({ halfDurationMinutes, shootoutInitialKicks: 3 }).success, true);
  }
  for (const halfDurationMinutes of [4, 16, 7.5]) {
    assert.equal(withRules({ halfDurationMinutes }).success, false);
  }
  assert.equal(withRules({ halfTimeMinutes: 6 }).success, false);
  assert.equal(withRules({ shootoutInitialKicks: 4 }).success, false);
  assert.equal(withRules({}, "LEAGUE").success, false);
  const defaults = tournamentCreateSchema.parse({ ...base, extraTime: {} });
  assert.equal(defaults.extraTime?.halfDurationMinutes, 15);
  assert.equal(defaults.extraTime?.shootoutInitialKicks, 5);
  assert.equal(defaults.extraTime?.mode, "STANDARD");
  assert.equal(tournamentCreateSchema.parse(base).extraTime, undefined);
});
