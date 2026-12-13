import assert from "node:assert/strict";
import test from "node:test";
import {
  acceptedField,
  assertDrawCurrent,
  drawFingerprint,
  validateSeedOrder,
} from "../apps/api/src/modules/tournaments/domain/draw.ts";
import { buildKnockoutBracket } from "../apps/api/src/modules/tournaments/domain/knockout-bracket.ts";

const entry = (
  id: string,
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "WITHDRAWN",
  createdAt: string,
) => ({
  id,
  status,
  createdAt,
});

test("the accepted field is only accepted entries, in registration order", () => {
  const field = acceptedField([
    entry("c", "ACCEPTED", "2026-12-03T10:00:00.000Z"),
    entry("p", "PENDING", "2026-12-01T10:00:00.000Z"),
    entry("a", "ACCEPTED", "2026-12-02T10:00:00.000Z"),
    entry("r", "REJECTED", "2026-12-02T11:00:00.000Z"),
    entry("w", "WITHDRAWN", "2026-12-02T12:00:00.000Z"),
  ]);
  assert.deepEqual(field, ["a", "c"]);
});

test("seed order must list every accepted entry exactly once", () => {
  validateSeedOrder(["a", "b", "c"], ["c", "a", "b"]);
  assert.throws(() => validateSeedOrder(["a", "b"], ["a"]), {
    code: "TOURNAMENT_SEED_ORDER_INVALID",
  });
  assert.throws(() => validateSeedOrder(["a", "b"], ["a", "a"]), {
    code: "TOURNAMENT_SEED_ORDER_INVALID",
  });
  assert.throws(() => validateSeedOrder(["a", "b"], ["a", "x"]), {
    code: "TOURNAMENT_SEED_ORDER_INVALID",
  });
});

test("the fingerprint identifies the exact field, its seeding and the tournament", () => {
  const field = ["a", "b", "c"];
  const base = drawFingerprint("t1", field, ["a", "b", "c"]);
  assert.equal(
    base,
    drawFingerprint("t1", ["c", "b", "a"], ["a", "b", "c"]),
    "field order is not part of the draw",
  );
  assert.notEqual(
    base,
    drawFingerprint("t1", field, ["b", "a", "c"]),
    "reseeding changes the draw",
  );
  assert.notEqual(
    base,
    drawFingerprint("t1", ["a", "b"], ["a", "b", "c"]),
    "a field change is a different draw",
  );
  assert.notEqual(
    base,
    drawFingerprint("t2", field, ["a", "b", "c"]),
    "another tournament is a different draw",
  );
  assert.doesNotThrow(() => assertDrawCurrent("t1", field, ["a", "b", "c"], undefined));
  assert.doesNotThrow(() => assertDrawCurrent("t1", field, ["a", "b", "c"], base));
  // A withdrawn entry still listed in the old seed order: the field changed, so the draw is stale.
  assert.throws(() => assertDrawCurrent("t1", ["a", "b"], ["a", "b", "c"], base), {
    code: "TOURNAMENT_DRAW_STALE",
  });
});

test("every field plays one fewer match than it has teams, byes excluded", () => {
  for (let teams = 2; teams <= 16; teams += 1) {
    const order = Array.from({ length: teams }, (_, index) => `e${index + 1}`);
    const bracket = buildKnockoutBracket(order);
    const byes = bracket.filter((match) => match.winnerEntryId !== null).length;
    assert.equal(bracket.length - byes, teams - 1, `${teams} teams`);
  }
});
