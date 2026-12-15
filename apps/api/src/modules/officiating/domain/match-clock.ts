import { OfficiatingError } from "./officiating-error.js";

// The authoritative match clock. Pure functions over a state snapshot: no I/O, no timers.
// The clock is an anchor, not a counter: while a period runs,
//   clock = elapsedBeforePeriodSeconds + (now - periodStartedAt)
// so nothing is written each second and a reload recovers the exact time.

export type ClockPhase = "READY" | "FIRST_HALF" | "HALF_TIME" | "SECOND_HALF" | "FULL_TIME";

/**
 * The rule set frozen at kickoff. The only supported set today is 2 x 45 minutes; the organizer's rule selection is
 * an open policy (V6 p.26), so no other revision is accepted by this implementation.
 */
export interface RulesSnapshot {
  readonly revision: number;
  readonly periodSeconds: number;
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
  readonly announcedAddedMinutes: number;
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
  revision: 0,
};

export function periodNumber(phase: ClockPhase): 1 | 2 {
  return phase === "SECOND_HALF" || phase === "FULL_TIME" ? 2 : 1;
}

export function isRunningPhase(phase: ClockPhase): boolean {
  return phase === "FIRST_HALF" || phase === "SECOND_HALF";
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

export function kickoff(state: ClockState, now: Date, ready: boolean): ClockState {
  if (state.phase !== "READY") {
    throw new OfficiatingError(
      "OFFICIATING_INVALID_TRANSITION",
      "The match has already kicked off",
    );
  }
  if (!ready) {
    throw new OfficiatingError(
      "OFFICIATING_NOT_READY",
      "Both sides must be decided before kickoff",
    );
  }
  return {
    ...state,
    rules: SUPPORTED_RULES,
    phase: "FIRST_HALF",
    periodStartedAt: now,
    elapsedBeforePeriodSeconds: 0,
    kickedOffAt: now,
    revision: state.revision + 1,
  };
}

export function endFirstPeriod(state: ClockState, now: Date): ClockState {
  if (state.phase !== "FIRST_HALF") {
    throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "The first half is not running");
  }
  if (state.stoppageStartedAt) {
    throw new OfficiatingError(
      "OFFICIATING_STOPPAGE_CONFLICT",
      "End the stoppage before the first half ends",
    );
  }
  return {
    ...state,
    phase: "HALF_TIME",
    periodStartedAt: null,
    elapsedBeforePeriodSeconds: clockSecondsAt(state, now),
    announcedAddedMinutes: 0,
    revision: state.revision + 1,
  };
}

export function startSecondHalf(state: ClockState, now: Date): ClockState {
  if (state.phase !== "HALF_TIME") {
    throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "Half-time is not in progress");
  }
  return {
    ...state,
    phase: "SECOND_HALF",
    periodStartedAt: now,
    announcedAddedMinutes: 0,
    revision: state.revision + 1,
  };
}

export function fullTime(state: ClockState, now: Date): ClockState {
  if (state.phase !== "SECOND_HALF") {
    throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "The second half is not running");
  }
  if (state.stoppageStartedAt) {
    throw new OfficiatingError(
      "OFFICIATING_STOPPAGE_CONFLICT",
      "End the stoppage before full time",
    );
  }
  return {
    ...state,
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
  return {
    ...state,
    stoppageStartedAt: null,
    firstHalfStoppageSeconds: state.firstHalfStoppageSeconds + (firstHalf ? elapsed : 0),
    secondHalfStoppageSeconds: state.secondHalfStoppageSeconds + (firstHalf ? 0 : elapsed),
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
  return { ...state, announcedAddedMinutes: minutes, revision: state.revision + 1 };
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
