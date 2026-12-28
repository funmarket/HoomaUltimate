import assert from "node:assert/strict";
import test from "node:test";
import {
  ARENA_OFFERED_RULE_SETS,
  arenaChallengeCreateSchema,
  arenaCompare,
  arenaRules,
  arenaScoresAllowed,
} from "@hooma/contracts/arena";
import {
  amountText,
  scoreText,
} from "../packages/frontend/src/arena/challenges/arena-challenge-text.js";

import { usualRules } from "../packages/frontend/src/arena/challenges/winning-rules.ts";

test("counts, times and matches each have their own winner and limits", () => {
  assert.ok(arenaCompare("PULL_UPS_V1", 12, 10) > 0);
  assert.ok(arenaCompare("RUN_V1", 1500, 1600) > 0);
  assert.equal(arenaCompare("BOXING_MATCH_V1", 0, 0), 0);
  assert.equal(arenaScoresAllowed("PULL_UPS_V1", 0, 3), true);
  assert.equal(arenaScoresAllowed("RUN_V1", 0, 3), false);
  assert.equal(arenaScoresAllowed("RUN_V1", 1.5, 3), false);
  assert.equal(arenaScoresAllowed("MMA_MATCH_V1", 1, 1), false);
});

test("results and amounts read the way athletes say them", () => {
  assert.equal(scoreText("RUN_V1", 1265, 0), "21:05");
  assert.equal(scoreText("CYCLE_V1", 3725, 0), "1:02:05");
  assert.equal(scoreText("BOXING_MATCH_V1", 0, 1), "Lost");
  assert.equal(amountText("SWIM_V1", 50), "50 m");
  assert.equal(amountText("RUN_V1", 5000), "5 km");
  assert.equal(amountText("MMA_MATCH_V1", 1), "1 round");
});

test("ball and racket games are scored, and a replaced rule is kept but no longer offered", () => {
  assert.deepEqual(
    (["FOOTBALL_MATCH_V1", "HANDBALL_MATCH_V1", "TENNIS_MATCH_V2"] as const).map((id) => [
      arenaRules(id).sport,
      arenaRules(id).counted,
    ]),
    [
      ["FOOTBALL", "goals"],
      ["HANDBALL", "points"],
      ["TENNIS", "points"],
    ],
  );
  assert.ok(arenaCompare("BASKETBALL_MATCH_V1", 21, 19) > 0);
  assert.ok(arenaCompare("TENNIS_MATCH_V1", 0, 1) < 0, "an old match keeps its rule");
  assert.ok(!ARENA_OFFERED_RULE_SETS.includes("TENNIS_MATCH_V1"));
  assert.ok(ARENA_OFFERED_RULE_SETS.includes("TENNIS_MATCH_V2"));
});

test("an athlete's own challenge has a name and one of four ways to win", () => {
  assert.ok(arenaCompare("OWN_HIGHEST_V1", 40, 30) > 0);
  assert.ok(arenaCompare("OWN_FASTEST_V1", 40, 30) < 0);
  assert.ok(arenaCompare("OWN_LONGEST_V1", 40, 30) > 0);
  assert.equal(arenaScoresAllowed("OWN_BEST_V1", 1, 1), false);
  assert.equal(scoreText("OWN_LONGEST_V1", 95, 0), "1:35");

  const send = (more: object) =>
    arenaChallengeCreateSchema.safeParse({
      username: "ben",
      over16: true,
      ruleSet: "OWN_LONGEST_V1",
      amount: null,
      startsAt: "2099-01-01T18:00:00.000Z",
      place: null,
      title: "  Plank   hold ",
      ...more,
    });
  assert.equal(send({}).data?.title, "Plank hold");
  for (const refused of [
    { title: null },
    { title: "   " },
    { title: "x".repeat(41) },
    { ruleSet: "PULL_UPS_V1" },
    { ruleSet: "TENNIS_MATCH_V1", title: null },
  ])
    assert.equal(send(refused).success, false, JSON.stringify(refused));
});

test("athletes add their own rules, and their own way to win where the winner is picked", () => {
  const send = (more: object) =>
    arenaChallengeCreateSchema.safeParse({
      username: "ben",
      over16: true,
      ruleSet: "OWN_BEST_V1",
      title: "Arm wrestling",
      amount: null,
      startsAt: "2099-01-01T18:00:00.000Z",
      place: null,
      ...more,
    });
  assert.deepEqual([send({}).data?.rules, send({}).data?.winRule], [[], null]);
  const own = send({
    winRule: "  First to pin   twice ",
    rules: ["Elbows  stay down", "No straps"],
  });
  assert.deepEqual(
    [own.data?.winRule, own.data?.rules],
    ["First to pin twice", ["Elbows stay down", "No straps"]],
  );
  const football = { ruleSet: "FOOTBALL_MATCH_V1", title: null, rules: ["Five a side"] };
  assert.deepEqual(send(football).data?.rules, ["Five a side"]);
  for (const refused of [
    { ...football, winRule: "Nicest goal" },
    { ruleSet: "OWN_HIGHEST_V1", winRule: "Nicest goal" },
    { rules: Array.from({ length: 11 }, () => "x") },
    { rules: ["x".repeat(121)] },
    { rules: ["   "] },
    { winRule: "x".repeat(121) },
  ])
    assert.equal(send(refused).success, false, JSON.stringify(refused));
});

test("every sport HOOMA offers says how it is usually won", () => {
  for (const ruleSet of ARENA_OFFERED_RULE_SETS.filter((id) => !arenaRules(id).own))
    assert.ok(usualRules(ruleSet).length >= 2, ruleSet);
});

test("an Esports challenge names its game, and the higher score wins", () => {
  const terms = {
    username: "bo",
    over16: true,
    ruleSet: "ESPORTS_MATCH_V1",
    amount: null,
    decidedBy: "ATHLETES",
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    place: null,
  };
  const named = arenaChallengeCreateSchema.safeParse({ ...terms, title: "Rocket League" });
  assert.equal(named.success, true, JSON.stringify(named.error?.issues));
  const nameless = arenaChallengeCreateSchema.safeParse({ ...terms, title: null });
  assert.deepEqual(
    nameless.error?.issues.map((issue) => issue.message),
    ["Name the game"],
  );
  assert.equal(arenaRules("ESPORTS_MATCH_V1").sport, "ESPORTS");
  assert.ok(arenaCompare("ESPORTS_MATCH_V1", 3, 1) > 0);
});
