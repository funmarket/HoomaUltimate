import type { PlayAttendanceSummary } from "@hooma/contracts/play";
import type { AttendanceTally } from "./event.repository.js";

/** Outcomes needed before a rate is shown; a single missed game is not a reputation. */
export const ATTENDANCE_RATE_MIN_RECORDED = 3;

/**
 * Read model only: derived from recorded Play outcomes (ATTENDED / NO_SHOW).
 * It is not a sanction, a public rating or a Pitch reservation penalty.
 */
export function attendanceSummary(tally: AttendanceTally | undefined): PlayAttendanceSummary {
  const attended = tally?.attended ?? 0;
  const recorded = attended + (tally?.noShow ?? 0);
  return {
    recorded,
    attended,
    rate: recorded >= ATTENDANCE_RATE_MIN_RECORDED ? attended / recorded : null,
  };
}
