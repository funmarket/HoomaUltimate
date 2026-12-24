import type { TrainingResult, TrainingSessionCreate } from "@hooma/contracts/training";
import {
  elapsedMs,
  pauseClock,
  resumeClock,
  startClock,
  type TrainingClock,
} from "./training-clock";
import { FIRST_5K } from "./run-plan";
import { breakTrack, emptyTrack, type Track } from "./run-track";
import { newItem } from "./training-plans";

export const RUNS_A_WEEK = 3;
const DAY_SECONDS = 86_400;

/** Which run of "First 5 km". Both count from 1. */
export type PlannedRun = { readonly week: number; readonly run: number };

/** One outdoor run in progress: plain data, stored on the phone. */
export type OutdoorRun = {
  readonly key: string;
  /** Null for a free run. */
  readonly planned: PlannedRun | null;
  readonly clock: TrainingClock;
  readonly track: Track;
  readonly startedAt: number;
  /** When the athlete was last seen running, in case the phone closes the app. */
  readonly lastAt: number;
  readonly endedAt: number | null;
};

export const startOutdoorRun = (
  planned: PlannedRun | null,
  key: string,
  now: number,
): OutdoorRun => ({
  key,
  planned,
  clock: startClock(now),
  track: emptyTrack(),
  startedAt: now,
  lastAt: now,
  endedAt: null,
});

export const runSecondsAt = (run: OutdoorRun, now: number): number =>
  Math.min(DAY_SECONDS, Math.floor(elapsedMs(run.clock, now) / 1_000));

export const pauseOutdoorRun = (run: OutdoorRun, now: number): OutdoorRun =>
  run.clock.since === null
    ? run
    : {
        ...run,
        clock: pauseClock(run.clock, now),
        track: breakTrack(run.track, "PAUSE"),
        lastAt: now,
      };

export const carryOnRun = (run: OutdoorRun, now: number): OutdoorRun => ({
  ...run,
  clock: resumeClock(run.clock, now),
  lastAt: now,
});

/** A run the phone closed: it stopped when it was last seen, and what came after is missing. */
export const leftBehind = (run: OutdoorRun): OutdoorRun =>
  run.clock.since === null
    ? run
    : { ...pauseOutdoorRun(run, run.lastAt), track: breakTrack(run.track, "GAP") };

export const stopRun = (run: OutdoorRun, now: number): OutdoorRun => {
  const paused = pauseOutdoorRun(run, now);
  return { ...paused, endedAt: Math.max(run.startedAt, paused.lastAt) };
};

export const runName = ({ planned }: Pick<OutdoorRun, "planned">): string =>
  planned ? `First 5 km, week ${planned.week}, run ${planned.run}` : "Run";

/** What is saved: totals only. Null when there is nothing worth keeping. */
export function runSession(run: OutdoorRun): TrainingSessionCreate | null {
  const endedAt = run.endedAt ?? run.lastAt;
  const value = runSecondsAt(run, endedAt);
  if (!value) return null;
  const distanceMeters = Math.round(run.track.distanceMeters);
  return {
    idempotencyKey: run.key,
    name: runName(run),
    items: [newItem("RUN")],
    rounds: 1,
    startedAt: new Date(run.startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    results: [
      {
        itemIndex: 0,
        round: 0,
        value,
        ...(distanceMeters ? { distanceMeters, splitSeconds: [...run.track.splitSeconds] } : {}),
      },
    ],
  };
}

/** True when the start was not measured or a part went missing on the way. */
export function partMissing({ track, startedAt }: OutdoorRun): boolean {
  const first = track.segments[0]?.[0];
  return track.gaps > 0 || (first !== undefined && first.at - startedAt > 30_000);
}

/** The last running part is over; the walk home does not have to be finished. */
export function plannedPartDone(run: OutdoorRun): boolean {
  const legs = run.planned ? (FIRST_5K[run.planned.week - 1] ?? []) : [];
  const needed = legs.slice(0, -1).reduce((total, { seconds }) => total + seconds, 0);
  return needed > 0 && runSecondsAt(run, run.endedAt ?? run.lastAt) >= needed;
}

export const nextRun = ({ week, run }: PlannedRun): PlannedRun =>
  run < RUNS_A_WEEK
    ? { week, run: run + 1 }
    : week < FIRST_5K.length
      ? { week: week + 1, run: 1 }
      : { week, run };

/** The fastest kilometre, and the fastest five in a row, of these trainings. */
export function bestRuns(
  sessions: readonly { readonly results: readonly TrainingResult[] }[],
): { km: number; fiveKm: number | null } | null {
  let km = Infinity;
  let fiveKm = Infinity;
  for (const { splitSeconds = [] } of sessions.flatMap(({ results }) => results)) {
    km = Math.min(km, ...splitSeconds);
    for (let end = 5; end <= splitSeconds.length; end += 1)
      fiveKm = Math.min(
        fiveKm,
        splitSeconds.slice(end - 5, end).reduce((sum, value) => sum + value, 0),
      );
  }
  return km === Infinity ? null : { km, fiveKm: fiveKm === Infinity ? null : fiveKm };
}
