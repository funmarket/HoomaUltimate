import assert from "node:assert/strict";
import test from "node:test";
import {
  addFix,
  breakTrack,
  emptyTrack,
  paceSeconds,
  type Fix,
  type Track,
} from "../packages/frontend/src/training/run-track";

const T = 1_800_000_000_000;
const METRES_PER_DEGREE = (6_371_000 * Math.PI) / 180;
/** A position so many metres north of the start, so many seconds into the run. */
const at = (metres: number, seconds: number, accuracyMeters = 5): Fix => ({
  latitude: 36.8 + metres / METRES_PER_DEGREE,
  longitude: 10.18,
  accuracyMeters,
  at: T + seconds * 1_000,
});
const follow = (fixes: Fix[], from: Track = emptyTrack()) => fixes.reduce(addFix, from);
/** One position a second at a steady speed, from one second to another. */
const steady = (metresPerSecond: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => at((from + i) * metresPerSecond, from + i));
const near = (actual: number, expected: number, by: number) =>
  assert.ok(Math.abs(actual - expected) <= by, `${actual} is not within ${by} of ${expected}`);

test("a steady run gives its distance, kilometre splits and pace", () => {
  const track = follow(steady(1_000 / 300, 0, 601));
  near(track.distanceMeters, 2_000, 8);
  assert.equal(track.splitSeconds.length, 2);
  for (const split of track.splitSeconds) near(split, 300, 1);
  near(paceSeconds(track)!, 300, 2);
});

test("standing still adds no distance", () => {
  const drift = Array.from({ length: 100 }, (_, i) => at((i % 5) * 2 - 4, i, 12));
  assert.equal(follow(drift).distanceMeters, 0);
  assert.equal(paceSeconds(follow(drift)), null);
});

test("a poor position and an impossible jump are ignored", () => {
  assert.deepEqual(follow([at(0, 0, 31)]), emptyTrack());
  const track = follow([at(0, 0), at(20, 5), at(900, 6), at(500, 8, 80), at(40, 10)]);
  near(track.distanceMeters, 40, 0.5);
  assert.equal(track.segments[0]!.length, 3);
});

test("one wrong first position does not stop the run from being counted", () => {
  const track = follow([at(5_000, 0), ...steady(3, 1, 60)]);
  near(track.distanceMeters, 177, 15);
  assert.equal(track.segments.length, 1);
});

test("positions out of order add nothing", () => {
  const track = follow([at(0, 0), at(20, 5)]);
  assert.equal(addFix(track, at(40, 5)), track);
  assert.equal(addFix(track, at(40, 3)), track);
});

test("a pause or a lost signal adds no distance and no time across it", () => {
  const first = follow(steady(4, 0, 100));
  const paused = breakTrack(first, "PAUSE");
  assert.equal(paused.gaps, 0);
  assert.equal(breakTrack(first, "GAP").gaps, 1);
  assert.equal(breakTrack(breakTrack(first, "GAP"), "GAP").gaps, 1);

  const later = Array.from({ length: 151 }, (_, i) => at(3_000 + i * 4, 1_000 + i));
  const track = follow(later, paused);
  near(track.distanceMeters, 1_000, 12);
  assert.equal(track.segments.length, 2);
  near(track.movingMs, 250_000, 3_000);
  if (track.splitSeconds.length) near(track.splitSeconds[0]!, 250, 3);
});

test("a break before the first position changes nothing", () => {
  assert.deepEqual(breakTrack(emptyTrack(), "PAUSE"), emptyTrack());
});

test("pace follows the last 200 metres, not the whole run", () => {
  const slow = steady(2, 0, 300);
  const fast = Array.from({ length: 100 }, (_, i) => at(600 + (i + 1) * 4, 300 + i + 1));
  near(paceSeconds(follow([...slow, ...fast]))!, 250, 3);
});

test("a stored track goes on after it is read back", () => {
  const half = follow(steady(4, 0, 100));
  const read = JSON.parse(JSON.stringify(half)) as Track;
  assert.deepEqual(follow(steady(4, 101, 300), read), follow(steady(4, 101, 300), half));
});
