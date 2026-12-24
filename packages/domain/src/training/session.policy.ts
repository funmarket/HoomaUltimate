import type { TrainingSessionCreate } from "@hooma/contracts/training";

export const TRAINING_SESSION_MAX_MS = 24 * 60 * 60 * 1000;
/** Phone clocks are rarely exact. */
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

export type TrainingSessionCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "ORDER" | "TOO_LONG" | "FUTURE" };

/** Times come from the athlete's phone, which may have kept the session offline for days. */
export function checkTrainingSession(
  { startedAt, endedAt }: Pick<TrainingSessionCreate, "startedAt" | "endedAt">,
  now: Date,
): TrainingSessionCheck {
  const start = Date.parse(startedAt);
  const end = Date.parse(endedAt);
  if (end < start) return { ok: false, reason: "ORDER" };
  if (end - start > TRAINING_SESSION_MAX_MS) return { ok: false, reason: "TOO_LONG" };
  if (end > now.getTime() + CLOCK_TOLERANCE_MS) return { ok: false, reason: "FUTURE" };
  return { ok: true };
}
