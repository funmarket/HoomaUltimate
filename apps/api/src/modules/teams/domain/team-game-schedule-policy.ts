export interface ProposedWindow {
  readonly startsAt: Date;
  readonly endsAt: Date;
}

export type ScheduleWindowViolation = "END_BEFORE_START" | "START_IN_PAST";

/** A proposal must end after it starts and kick off in the future. */
export function validateProposedWindow(
  window: ProposedWindow,
  now: Date,
): ScheduleWindowViolation | null {
  if (window.endsAt <= window.startsAt) return "END_BEFORE_START";
  if (window.startsAt <= now) return "START_IN_PAST";
  return null;
}
