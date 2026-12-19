import assert from "node:assert/strict";
import test from "node:test";
import {
  assertFrozenParticipant,
  assertSubstitution,
  replayField,
  type FrozenPlayer,
} from "../apps/api/src/modules/officiating/domain/fixture-lineup.js";

const frozen: FrozenPlayer[] = [
  { userId: "h1", side: "HOME", role: "STARTER" },
  { userId: "h2", side: "HOME", role: "BENCH" },
  { userId: "a1", side: "AWAY", role: "STARTER" },
];

test("the field is replayed from the frozen lineup and recorded substitutions", () => {
  const before = replayField(frozen, []);
  assert.ok(before.onField.HOME.has("h1"));
  assert.ok(before.bench.HOME.has("h2"));
  const after = replayField(frozen, [
    { side: "HOME", kind: "SUB", playerUserId: "h1", incomingUserId: "h2" },
  ]);
  assert.ok(!after.onField.HOME.has("h1"));
  assert.ok(after.onField.HOME.has("h2"));
  assert.ok(after.bench.HOME.has("h1"), "a player taken off is a substitute again");
});

test("only a frozen player of the side is eligible for attribution", () => {
  const field = replayField(frozen, []);
  assert.doesNotThrow(() => assertFrozenParticipant(field, "HOME", "h2"));
  assert.doesNotThrow(() => assertFrozenParticipant(field, "HOME", null));
  assert.throws(() => assertFrozenParticipant(field, "AWAY", "h1"), {
    code: "OFFICIATING_PARTICIPANT_INVALID",
  });
  assert.throws(() => assertFrozenParticipant(field, "HOME", "stranger"), {
    code: "OFFICIATING_PARTICIPANT_INVALID",
  });
});

test("a substitution needs the player coming off on the pitch and a substitute coming on", () => {
  const field = replayField(frozen, []);
  assert.doesNotThrow(() => assertSubstitution(field, "HOME", "h1", "h2"));
  // The substitute is not on the pitch, so cannot be the one coming off.
  assert.throws(() => assertSubstitution(field, "HOME", "h2", "h1"), {
    code: "OFFICIATING_SUBSTITUTION_INVALID",
  });
  // A starter already on the pitch cannot be brought on again.
  assert.throws(() => assertSubstitution(field, "HOME", "h1", "h1"), {
    code: "OFFICIATING_SUBSTITUTION_INVALID",
  });
  // A player after being substituted off cannot be the one coming off again.
  const subbed = replayField(frozen, [
    { side: "HOME", kind: "SUB", playerUserId: "h1", incomingUserId: "h2" },
  ]);
  assert.throws(() => assertSubstitution(subbed, "HOME", "h1", "h2"), {
    code: "OFFICIATING_SUBSTITUTION_INVALID",
  });
});

test("an empty frozen lineup never admits player IDs from historical events", () => {
  const field = replayField(
    [],
    [
      { side: "HOME", kind: "SUB", playerUserId: "h1", incomingUserId: "h2" },
      { side: "AWAY", kind: "CARD", playerUserId: "a1", incomingUserId: null, cardKind: "RED" },
    ],
  );
  assert.equal(field.onField.HOME.size, 0);
  assert.equal(field.dismissed.size, 0);
  assert.doesNotThrow(() => assertFrozenParticipant(field, "HOME", null));
  assert.throws(() => assertFrozenParticipant(field, "HOME", "h2"), {
    code: "OFFICIATING_PARTICIPANT_INVALID",
  });
});
