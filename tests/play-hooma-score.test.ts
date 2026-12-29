import assert from "node:assert/strict";
import test from "node:test";
import { calculatePlayHoomaScore } from "../apps/api/src/modules/events/domain/play-hooma-score.js";
import {
  calculatePlayScoreFromRecords,
  summarizePlayScoreFromRecords,
} from "../apps/api/src/bootstrap/play-hooma-score.js";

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

test("official facts from other football formats share Play's single score seed and average", () => {
  const emptyPlay = { final: [], live: [] } as const;
  assert.equal(calculatePlayScoreFromRecords(emptyPlay, none), 50);
  assert.equal(
    calculatePlayScoreFromRecords(emptyPlay, none, [{ goals: 1, yellowCards: 0, redCards: 0 }]),
    75,
  );
  assert.equal(
    calculatePlayScoreFromRecords(emptyPlay, none, [
      { goals: 1, yellowCards: 0, redCards: 0 },
      { goals: 1, yellowCards: 0, redCards: 0 },
    ]),
    83,
  );
});

test("a calculated 50 with outcomes is distinct from the empty seed", () => {
  const blank = { final: [], live: [] } as const;
  assert.deepEqual(summarizePlayScoreFromRecords(blank, none), { rating: 50, hasOutcomes: false });
  assert.deepEqual(
    summarizePlayScoreFromRecords(blank, { organized: 0, attended: 1, noShows: 0 }, [
      { goals: 0, yellowCards: 0, redCards: 1 },
    ]),
    { rating: 50, hasOutcomes: true },
  );
});

test("an active day contributes one 100-point outcome to the weighted score", () => {
  const attendance = { organized: 0, attended: 1, noShows: 0 };
  assert.equal(calculatePlayHoomaScore([], attendance, undefined, 1), 78);
  assert.equal(calculatePlayHoomaScore([], attendance, undefined, 2), 84);
});
