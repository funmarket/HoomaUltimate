import assert from "node:assert/strict";
import test from "node:test";
import {
  numberPrivateParticipants,
  privateParticipantLabel,
} from "../apps/api/src/modules/officiating/domain/private-participants.js";

test("private participant numbers reserve explicit numbers before assigning anonymous numbers", () => {
  assert.deepEqual(
    numberPrivateParticipants([
      { role: "STARTER" },
      { nickname: "Player Name", number: 1, role: "STARTER" },
      { role: "BENCH" },
      { number: 10, role: "BENCH" },
    ]),
    [
      { role: "STARTER", nickname: null, number: 2 },
      { role: "STARTER", nickname: "Player Name", number: 1 },
      { role: "BENCH", nickname: null, number: 3 },
      { role: "BENCH", nickname: null, number: 10 },
    ],
  );
});
test("duplicate explicit shirt numbers on a side are refused", () => {
  assert.throws(
    () =>
      numberPrivateParticipants([
        { number: 10, role: "STARTER" },
        { number: 10, role: "BENCH" },
      ]),
    { code: "OFFICIATING_PARTICIPANT_INVALID" },
  );
});
test("redaction changes only the display label to the stable number", () => {
  assert.equal(
    privateParticipantLabel({ nickname: "Player Name", number: 10 }),
    "Player Name · #10",
  );
  assert.equal(privateParticipantLabel({ nickname: null, number: 10 }), "#10");
});
