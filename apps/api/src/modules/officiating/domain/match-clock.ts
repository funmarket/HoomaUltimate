import type { ExtraTimeRules, OfficiatingPreparation } from "@hooma/contracts/officiating";
import { OfficiatingError } from "./officiating-error.js";

// The authoritative match clock. Pure functions over a state snapshot: no I/O, no timers.
// The clock is an anchor, not a counter: while a period runs,
//   clock = elapsedBeforePeriodSeconds + (now - periodStartedAt)
// so nothing is written each second and a reload recovers the exact time.

export type ClockPhase =
  | "READY"
  | "FIRST_HALF"
  | "HALF_TIME"
  | "SECOND_HALF"
  | "ET_FIRST_HALF"
  | "ET_HALF_TIME"
  | "ET_SECOND_HALF"
  | "FULL_TIME";

/** The regulation timing and optional knockout configuration frozen together at kickoff. */
export interface RulesSnapshot {
  readonly revision: number;
  readonly periodSeconds: number;
  readonly extraTime?: ExtraTimeRules;
  readonly regulation?: Omit<OfficiatingPreparation["templates"][number], "periodSeconds">;
}

export const SUPPORTED_RULES: RulesSnapshot = { revision: 1, periodSeconds: 2700 };

export interface ClockState {
  readonly rules: RulesSnapshot | null;
  readonly phase: ClockPhase;
  readonly periodStartedAt: Date | null;
  readonly elapsedBeforePeriodSeconds: number;
  readonly kickedOffAt: Date | null;
  readonly stoppageStartedAt: Date | null;
  readonly firstHalfStoppageSeconds: number;
  readonly secondHalfStoppageSeconds: number;
  readonly extraTimeFirstHalfStoppageSeconds?: number;
  readonly extraTimeSecondHalfStoppageSeconds?: number;
  readonly announcedAddedMinutes: number;
  /** Null/absent means no retained announcement for that period (including legacy history). */
  readonly firstHalfAnnouncedAddedMinutes?: number | null;
  readonly secondHalfAnnouncedAddedMinutes?: number | null;
  readonly extraTimeFirstHalfAnnouncedAddedMinutes?: number | null;
  readonly extraTimeSecondHalfAnnouncedAddedMinutes?: number | null;
  readonly revision: number;
}

export const OPERATIONAL_LIMIT_MS = 180 * 60 * 1000;

export const EMPTY_CLOCK: ClockState = {
  rules: null,
  phase: "READY",
  periodStartedAt: null,
  elapsedBeforePeriodSeconds: 0,
  kickedOffAt: null,
  stoppageStartedAt: null,
  firstHalfStoppageSeconds: 0,
  secondHalfStoppageSeconds: 0,
  announcedAddedMinutes: 0,
  firstHalfAnnouncedAddedMinutes: null,
  secondHalfAnnouncedAddedMinutes: null,
  extraTimeFirstHalfAnnouncedAddedMinutes: null,
  extraTimeSecondHalfAnnouncedAddedMinutes: null,
  revision: 0,
};

export function periodNumber(phase: ClockPhase): 1 | 2 | 3 | 4 {
  if (phase === "ET_FIRST_HALF" || phase === "ET_HALF_TIME") return 3;
  if (phase === "ET_SECOND_HALF") return 4;
  return phase === "SECOND_HALF" || phase === "FULL_TIME" ? 2 : 1;
}

export function isRunningPhase(phase: ClockPhase): boolean {
  return phase === "FIRST_HALF" || phase === "SECOND_HALF" || isExtraTimeRunning(phase);
}

export function isExtraTimeRunning(phase: ClockPhase): phase is "ET_FIRST_HALF" | "ET_SECOND_HALF" {
  return phase === "ET_FIRST_HALF" || phase === "ET_SECOND_HALF";
}

const ANNOUNCEMENT_FIELD = {
  1: "firstHalfAnnouncedAddedMinutes",
  2: "secondHalfAnnouncedAddedMinutes",
  3: "extraTimeFirstHalfAnnouncedAddedMinutes",
  4: "extraTimeSecondHalfAnnouncedAddedMinutes",
} as const;

/** Preserve a known current minimum before a transition, including a legacy live Board. */
export function retainCurrentAnnouncement(state: ClockState): ClockState {
  if (state.phase === "READY" || state.phase === "FULL_TIME" || state.announcedAddedMinutes === 0) {
    return state;
  }
  return {
    ...state,
    [ANNOUNCEMENT_FIELD[periodNumber(state.phase)]]: state.announcedAddedMinutes,
  };
}

export function startExtraTime(state: ClockState, now: Date): ClockState {
  if (state.phase !== "FULL_TIME" || !state.rules?.extraTime) {
    throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "Extra time is unavailable");
  }
  return {
    ...state,
    // Extra time starts after regulation full time; preserve a known legacy second-half minimum.
    ...(state.announcedAddedMinutes > 0 && {
      secondHalfAnnouncedAddedMinutes: state.announcedAddedMinutes,
    }),
    phase: "ET_FIRST_HALF",
    periodStartedAt: now,
    announcedAddedMinutes: 0,
    revision: state.revision + 1,
  };
}

/** Whole seconds elapsed on the match clock at `now`. Never negative. */
export function clockSecondsAt(state: ClockState, now: Date): number {
  if (!state.periodStartedAt) return state.elapsedBeforePeriodSeconds;
  const running = Math.floor((now.getTime() - state.periodStartedAt.getTime()) / 1000);
  return state.elapsedBeforePeriodSeconds + Math.max(0, running);
}

/** Seconds of the active stoppage at `now`, or null when no stoppage is running. */
export function activeStoppageSeconds(state: ClockState, now: Date): number | null {
  if (!state.stoppageStartedAt) return null;
  return Math.max(0, Math.floor((now.getTime() - state.stoppageStartedAt.getTime()) / 1000));
}

export function kickoff(
  state: ClockState,
  now: Date,
  contextReady: boolean,
  extraTime?: ExtraTimeRules,
  regulation: RulesSnapshot = SUPPORTED_RULES,
): ClockState {
  if (state.phase !== "READY") {
    throw new OfficiatingError(
      "OFFICIATING_INVALID_TRANSITION",
      "The match has already kicked off",
    );
  }
  if (!contextReady) {
    throw new OfficiatingError(
      "OFFICIATING_NOT_READY",
      "Both sides must be decided before kickoff",
    );
  }
  return {
    ...state,
    rules: extraTime ? { ...regulation, extraTime: { ...extraTime } } : regulation,
    phase: "FIRST_HALF",
    periodStartedAt: now,
    elapsedBeforePeriodSeconds: 0,
    kickedOffAt: now,
    revision: state.revision + 1,
  };
}

export function endFirstPeriod(state: ClockState, now: Date): ClockState {
  if (state.phase !== "FIRST_HALF" && state.phase !== "ET_FIRST_HALF") {
    throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "The first half is not running");
  }
  if (state.stoppageStartedAt) {
    throw new OfficiatingError(
      "OFFICIATING_STOPPAGE_CONFLICT",
      "End the stoppage before the first half ends",
    );
  }
  return {
    ...retainCurrentAnnouncement(state),
    phase: state.phase === "ET_FIRST_HALF" ? "ET_HALF_TIME" : "HALF_TIME",
    periodStartedAt: null,
    elapsedBeforePeriodSeconds: clockSecondsAt(state, now),
    revision: state.revision + 1,
  };
}

export function startSecondHalf(state: ClockState, now: Date): ClockState {
  if (state.phase !== "HALF_TIME" && state.phase !== "ET_HALF_TIME") {
    throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "Half-time is not in progress");
  }
  return {
    ...retainCurrentAnnouncement(state),
    phase: state.phase === "ET_HALF_TIME" ? "ET_SECOND_HALF" : "SECOND_HALF",
    periodStartedAt: now,
    announcedAddedMinutes: 0,
    revision: state.revision + 1,
  };
}

export function fullTime(state: ClockState, now: Date, goldenGoal = false): ClockState {
  if (
    state.phase !== "SECOND_HALF" &&
    state.phase !== "ET_SECOND_HALF" &&
    !(goldenGoal && state.phase === "ET_FIRST_HALF")
  ) {
    throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "The second half is not running");
  }
  if (state.stoppageStartedAt) {
    throw new OfficiatingError(
      "OFFICIATING_STOPPAGE_CONFLICT",
      "End the stoppage before full time",
    );
  }
  return {
    ...retainCurrentAnnouncement(state),
    phase: "FULL_TIME",
    periodStartedAt: null,
    elapsedBeforePeriodSeconds: clockSecondsAt(state, now),
    revision: state.revision + 1,
  };
}

/** Starts the stoppage stopwatch. The match clock keeps running; this never touches periodStartedAt. */
export function startStoppage(state: ClockState, now: Date): ClockState {
  if (!isRunningPhase(state.phase)) {
    throw new OfficiatingError(
      "OFFICIATING_INVALID_TRANSITION",
      "A stoppage can only start while a period is running",
    );
  }
  if (state.stoppageStartedAt) {
    throw new OfficiatingError("OFFICIATING_STOPPAGE_CONFLICT", "A stoppage is already running");
  }
  return { ...state, stoppageStartedAt: now, revision: state.revision + 1 };
}

export function endStoppage(state: ClockState, now: Date): ClockState {
  const elapsed = activeStoppageSeconds(state, now);
  if (elapsed === null) {
    throw new OfficiatingError("OFFICIATING_STOPPAGE_CONFLICT", "No stoppage is running");
  }
  // A stoppage ends inside the period it started in, so its time is booked to that half only.
  const firstHalf = state.phase === "FIRST_HALF";
  const regulation = !isExtraTimeRunning(state.phase);
  return {
    ...state,
    stoppageStartedAt: null,
    firstHalfStoppageSeconds:
      state.firstHalfStoppageSeconds + (regulation && firstHalf ? elapsed : 0),
    secondHalfStoppageSeconds:
      state.secondHalfStoppageSeconds + (regulation && !firstHalf ? elapsed : 0),
    ...(state.phase === "ET_FIRST_HALF" && {
      extraTimeFirstHalfStoppageSeconds: (state.extraTimeFirstHalfStoppageSeconds ?? 0) + elapsed,
    }),
    ...(state.phase === "ET_SECOND_HALF" && {
      extraTimeSecondHalfStoppageSeconds: (state.extraTimeSecondHalfStoppageSeconds ?? 0) + elapsed,
    }),
    revision: state.revision + 1,
  };
}

/** The official's minimum added time for the current half. The official announces it; nothing ends automatically. */
export function announceAddedTime(state: ClockState, minutes: number): ClockState {
  if (!isRunningPhase(state.phase)) {
    throw new OfficiatingError(
      "OFFICIATING_INVALID_TRANSITION",
      "Added time is announced during a running period",
    );
  }
  if (minutes < state.announcedAddedMinutes) {
    throw new OfficiatingError(
      "OFFICIATING_INVALID_TRANSITION",
      "Announced added time cannot be reduced",
    );
  }
  return {
    ...state,
    announcedAddedMinutes: minutes,
    [ANNOUNCEMENT_FIELD[periodNumber(state.phase)]]: minutes,
    revision: state.revision + 1,
  };
}

/** Sporting events may be recorded only while play is live: a running period, not during a break. */
export function assertEventsAllowed(state: ClockState): void {
  if (!isRunningPhase(state.phase)) {
    throw new OfficiatingError(
      "OFFICIATING_EVENT_NOT_ALLOWED",
      "Events can only be recorded while a period is running",
    );
  }
}

/** Provisional score from the recorded goals. Own goals and shootouts are not modelled. */
export function goalsFor(
  events: readonly { readonly kind: string; readonly side: string | null }[],
): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const event of events) {
    if (event.kind !== "GOAL") continue;
    if (event.side === "HOME") home += 1;
    if (event.side === "AWAY") away += 1;
  }
  return { home, away };
}
