import assert from "node:assert/strict";
import test from "node:test";
import { officiatingPeriodSchema } from "@hooma/contracts/officiating";
import {
  actualToss,
  matchRuleTemplates,
} from "../apps/api/src/modules/officiating/domain/match-preparation.js";
import { EMPTY_CLOCK, kickoff } from "../apps/api/src/modules/officiating/domain/match-clock.js";
import { preparationCommand } from "./helpers/officiating-preparation.js";

test("the actual toss derives both ends and restarts, never chooses a random winner", () => {
  for (const winner of ["HOME", "AWAY"] as const)
    for (const choice of ["KICKOFF", "END"] as const)
      for (const winnerAttacks of ["LEFT", "RIGHT"] as const) {
        const outcome = actualToss({ winner, choice, winnerAttacks });
        assert.equal(outcome.winner, winner);
        assert.equal(outcome.firstHalf[winner], winnerAttacks);
        assert.equal(outcome.secondHalf.AWAY, outcome.firstHalf.HOME);
        assert.equal(outcome.secondHalf.HOME, outcome.firstHalf.AWAY);
        assert.equal(outcome.firstKickoff === winner, choice === "KICKOFF");
        assert.notEqual(outcome.firstKickoff, outcome.secondKickoff);
      }
});

test("supported template follows the owning context and freezes only at kickoff", () => {
  assert.equal(matchRuleTemplates({ competition: "KNOCKOUT" })[0]?.resolution, "KNOCKOUT");
  assert.equal(matchRuleTemplates({ playEventId: "play" })[0]?.resolution, "NO_OFFICIAL_RESULT");
  assert.equal(matchRuleTemplates({ competition: "LEAGUE" }).length, 1);
  const { periodSeconds, ...regulation } = matchRuleTemplates({ privateFixtureId: "private" })[1]!;
  const rules = { revision: 9, periodSeconds, regulation };
  const anchor = new Date();
  assert.equal(EMPTY_CLOCK.rules, null);
  const running = kickoff(EMPTY_CLOCK, anchor, true, undefined, rules);
  assert.equal(running.kickedOffAt, anchor);
  assert.deepEqual(running.rules, rules);
  assert.equal(running.elapsedBeforePeriodSeconds, 0);
  assert.equal(officiatingPeriodSchema.safeParse(preparationCommand(0)).success, true);
  assert.equal(
    officiatingPeriodSchema.safeParse({ command: "SAVE_PREPARATION", expectedRevision: 0 }).success,
    false,
  );
  assert.equal(
    officiatingPeriodSchema.safeParse({ ...preparationCommand(0), command: "KICKOFF" }).success,
    false,
  );
});

test("preparation accepts named or unset kit colours for the two sides", () => {
  const command = preparationCommand(0);
  const kitColours = { HOME: "RED", AWAY: null };
  const parseWith = (selection: unknown) =>
    officiatingPeriodSchema.safeParse({
      ...command,
      preparation: { ...command.preparation, kitColours: selection },
    });
  const valid = parseWith(kitColours);
  assert.equal(valid.success, true);
  if (valid.success) assert.deepEqual(valid.data.preparation?.kitColours, kitColours);
  assert.equal(parseWith({ HOME: "RED" }).success, false);
  assert.equal(parseWith({ HOME: "invalid", AWAY: "BLUE" }).success, false);
  assert.equal(parseWith({ HOME: null, AWAY: null, referee: "BLACK" }).success, false);
  assert.equal(officiatingPeriodSchema.safeParse(command).success, true);
});

test("an unset toss is not a match toss, so it never blocks the Board", () => {
  assert.equal(actualToss({ winner: null, choice: null, winnerAttacks: null }), null);
  assert.equal(actualToss({ winner: "HOME", choice: "KICKOFF", winnerAttacks: null }), null);
});
