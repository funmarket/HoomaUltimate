import assert from "node:assert/strict";
import test from "node:test";
import { trainingSessionCreateSchema } from "@hooma/contracts/training";
import {
  bestRuns,
  leftBehind,
  nextRun,
  plannedPartDone,
  runSession,
  startOutdoorRun,
  stopRun,
} from "../packages/frontend/src/training/run-session";
import {
  dropRoute,
  keepOutdoorRun,
  keepRoute,
  readOutdoorRun,
  readRoutes,
} from "../packages/frontend/src/training/run-store";
import { averagePace } from "../packages/frontend/src/training/run-text";
import { addFix } from "../packages/frontend/src/training/run-track";

const T = 1_800_000_000_000;
const KEY = "2f0d3c4e-6a55-4f0e-9f0a-3a7c5a1f7c11";
const kept = new Map<string, string>();
let room = Infinity;
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      let used = value.length;
      for (const [other, text] of kept) if (other !== key) used += text.length;
      if (used > room) throw new Error("QuotaExceededError");
      kept.set(key, value);
    },
    removeItem: (key: string) => void kept.delete(key),
  },
});
const fix = (i: number) => ({
  latitude: 36.8 + i / 10_000,
  longitude: 10.123456789,
  accuracyMeters: 5,
  at: T + i * 4_000,
});
const running = (fixes: number) => {
  const run = startOutdoorRun({ week: 2, run: 3 }, KEY, T);
  return {
    ...run,
    track: Array.from({ length: fixes }, (_, i) => fix(i)).reduce(addFix, run.track),
  };
};

test("what is sent fits the contract and holds no position", () => {
  const ended = stopRun(running(200), T + 1_000_000);
  const body = trainingSessionCreateSchema.parse(runSession(ended));
  assert.equal(body.name, "First 5 km, week 2, run 3");
  assert.equal(body.results[0]!.value, 1_000);
  assert.ok(body.results[0]!.distanceMeters! > 2_000);
  assert.doesNotMatch(JSON.stringify(runSession(ended)), /36\.8|10\.12/);
  const timer = runSession(stopRun(startOutdoorRun(null, KEY, T), T + 60_000))!;
  assert.deepEqual(timer.results, [{ itemIndex: 0, round: 0, value: 60 }]);
  assert.equal(timer.name, "Run");
  assert.equal(runSession(stopRun(startOutdoorRun(null, KEY, T), T + 200)), null);
});

test("time while the app was closed is not running time", () => {
  const run = { ...running(10), lastAt: T + 40_000 };
  const back = leftBehind(run);
  assert.deepEqual(back.clock, { before: 40_000, since: null });
  assert.equal(back.track.gaps, 1);
  assert.equal(leftBehind(back), back);
});

test("the plan goes on after its last running part, and stays at the end", () => {
  assert.deepEqual(nextRun({ week: 1, run: 1 }), { week: 1, run: 2 });
  assert.deepEqual(nextRun({ week: 1, run: 3 }), { week: 2, run: 1 });
  assert.deepEqual(nextRun({ week: 9, run: 3 }), { week: 9, run: 3 });
  const end = (seconds: number) =>
    plannedPartDone(stopRun(startOutdoorRun({ week: 9, run: 1 }, KEY, T), T + seconds * 1_000));
  assert.equal(end(2_099), false);
  assert.equal(end(2_100), true);
});

test("pace and bests come from whole kilometres", () => {
  assert.equal(averagePace([300, 320]), 310);
  assert.equal(averagePace([]), null);
  const session = (splitSeconds?: number[]) => ({
    results: [{ itemIndex: 0, round: 0, value: 1, ...(splitSeconds ? { splitSeconds } : {}) }],
  });
  assert.deepEqual(bestRuns([session([300, 280]), session()]), { km: 280, fiveKm: null });
  assert.deepEqual(bestRuns([session([400, 300, 300, 300, 300, 290]), session([305])]), {
    km: 290,
    fiveKm: 1_490,
  });
  assert.equal(bestRuns([session()]), null);
});

test("the newest twenty routes stay, small enough to keep", () => {
  kept.clear();
  for (let i = 0; i < 22; i += 1) keepRoute("ana", `run-${i}`, running(30).track.segments);
  const routes = readRoutes("ana");
  assert.equal(routes.length, 20);
  assert.equal(routes[0]!.key, "run-21");
  assert.deepEqual(routes[0]!.segments[0]![1], { latitude: 36.8001, longitude: 10.12346 });
  assert.deepEqual(readRoutes("ben"), []);
  dropRoute("ana", "run-21");
  assert.equal(readRoutes("ana")[0]!.key, "run-20");
});

test("a full phone loses drawings, never the run", () => {
  kept.clear();
  const run = running(400);
  room = 4_000;
  keepOutdoorRun("ana", run);
  const back = readOutdoorRun("ana")!;
  assert.equal(back.track.distanceMeters, run.track.distanceMeters);
  assert.deepEqual(back.track.segments, []);
  keepOutdoorRun("ana", null);
  for (let i = 0; i < 8; i += 1) keepRoute("ana", `run-${i}`, running(40).track.segments);
  assert.equal(readRoutes("ana")[0]!.key, "run-7");
  assert.ok(readRoutes("ana").length < 8);
  room = Infinity;
});
