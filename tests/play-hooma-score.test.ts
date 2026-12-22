import assert from "node:assert/strict";
import test from "node:test";
import { calculatePlayHoomaScore } from "../apps/api/src/modules/events/domain/play-hooma-score.js";

const none = { organized: 0, attended: 0, noShows: 0 };

test("Play score seeds once, rounds once and scores second cautions per fixture", () => {
  assert.equal(calculatePlayHoomaScore([], none), 50);
  assert.equal(calculatePlayHoomaScore([{ goals: 1, yellowCards: 1, redCards: 0 }], none), 62);
  assert.equal(calculatePlayHoomaScore([{ goals: 0, yellowCards: 1, redCards: 0 }], none), 43);
  const dismissal = { goals: 0, yellowCards: 2, redCards: 1 };
  assert.equal(calculatePlayHoomaScore([dismissal], none), 33);
  assert.equal(calculatePlayHoomaScore([dismissal, dismissal], none), 30);
  assert.equal(calculatePlayHoomaScore([], { organized: 1, attended: 1, noShows: 1 }), 60);
});
