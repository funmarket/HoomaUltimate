import assert from "node:assert/strict";
import test from "node:test";
import type { TeamGameFormationInput } from "@hooma/contracts/team-games";
import { validateGameFormation } from "../apps/api/src/modules/teams/domain/team-game-formation-policy.js";

const side = new Set(["a", "b", "c", "d", "e", "f"]);
const make = (
  starters: Array<string | null>,
  bench: string[] = [],
  published = true,
): TeamGameFormationInput => ({
  name: "Plan",
  formation: "2-2",
  matchFormat: "FIVE_V_FIVE",
  published,
  slots: starters.map((participantId, sortOrder) => ({
    participantId,
    position: "ANY",
    x: 50,
    y: 50,
    isStarter: true,
    sortOrder,
  })),
  bench,
});

test("a complete formation with a distinct bench is valid", () => {
  assert.equal(
    validateGameFormation(make(["a", "b", "c", "d", "e"], ["f"]), "FIVE_V_FIVE", side),
    null,
  );
});

test("violations are reported for foreign players, duplicates, overlap, incomplete publish and format", () => {
  assert.equal(
    validateGameFormation(make(["a", "b", "c", "d", "x"]), "FIVE_V_FIVE", side),
    "PARTICIPANT_NOT_ON_SIDE",
  );
  assert.equal(
    validateGameFormation(make(["a", "a", "c", "d", "e"]), "FIVE_V_FIVE", side),
    "PARTICIPANT_DUPLICATE",
  );
  assert.equal(
    validateGameFormation(make(["a", "b", "c", "d", "e"], ["a"]), "FIVE_V_FIVE", side),
    "BENCH_OVERLAPS_STARTERS",
  );
  assert.equal(
    validateGameFormation(make(["a", "b", "c", "d", null]), "FIVE_V_FIVE", side),
    "PUBLISH_INCOMPLETE",
  );
  assert.equal(
    validateGameFormation(make(["a", "b", "c", "d", null], [], false), "FIVE_V_FIVE", side),
    null,
  );
  assert.equal(
    validateGameFormation(make(["a", "b", "c", "d", "e"]), "SEVEN_V_SEVEN", side),
    "FORMAT_MISMATCH",
  );
});
