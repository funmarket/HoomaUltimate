import assert from "node:assert/strict";
import test from "node:test";
import { arenaCompare, arenaScoresAllowed } from "@hooma/contracts/arena";
import {
  amountText,
  scoreText,
} from "../packages/frontend/src/arena/challenges/arena-challenge-text.js";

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
