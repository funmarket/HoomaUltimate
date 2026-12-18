import type { OfficiatingState } from "@hooma/contracts/officiating";

export function durationLabel(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Display a football clock using the current period's actual elapsed anchor, not the last whistle time. */
export function refereeClockLabel(
  state: Pick<
    OfficiatingState,
    "clockSeconds" | "clockRunning" | "phase" | "rules" | "periodElapsedSeconds"
  >,
  sinceRead: number,
): string {
  const ticking = state.clockRunning ? sinceRead : 0;
  const elapsed = state.periodElapsedSeconds;
  const period = state.rules?.periodSeconds;
  if (elapsed == null || !period) return durationLabel(state.clockSeconds + ticking);
  const regulation =
    state.phase === "FIRST_HALF" ||
    state.phase === "HALF_TIME" ||
    state.phase === "SECOND_HALF" ||
    state.phase === "FULL_TIME";
  if (!regulation) return durationLabel(state.clockSeconds + ticking);
  const base = state.phase === "SECOND_HALF" || state.phase === "FULL_TIME" ? period : 0;
  const within = elapsed + ticking;
  if (within <= period) return durationLabel(base + within);
  return `${Math.floor((base + period) / 60)}+${durationLabel(within - period).replace(/^0(?=\d:)/, "")}`;
}

export function loggedStoppageSeconds(
  state: Pick<OfficiatingState, "periodNumber" | "stoppageTotals">,
): number {
  const totals = state.stoppageTotals;
  return (
    [
      totals.firstHalfSeconds,
      totals.secondHalfSeconds,
      totals.extraTimeFirstHalfSeconds ?? 0,
      totals.extraTimeSecondHalfSeconds ?? 0,
    ][state.periodNumber - 1] ?? 0
  );
}

export const liveRefereeEnglish = {
  board: "Referee Board",
  live: "LIVE MATCH",
  paused: "PAUSED",
  score: "Score",
  clock: "Match clock",
  stopwatch: "Stoppage stopwatch",
  keepsRunning: "Clock keeps running.",
  startStop: "Start stoppage",
  endStop: "End stoppage",
  record: "Record an event",
  events: "Match events",
  emptyEvents: "No events recorded yet.",
  timeline: "Timeline, latest first",
  added: "Added time",
  emergency: "Emergency Pause",
  resume: "Resume match",
  periods: "Period controls",
  final: "Final whistle",
  half: "Half-time",
  extraHalf: "Half-time in extra time",
  interval: "Half-time interval",
  waits: "Ready for the referee to restart.",
  restart: "Start second half",
  extraRestart: "Start second half of extra time",
  announce: "Announce",
  minus: "Remove one minute",
  plus: "Add one minute",
  minimum: "Minimum",
  logged: "Logged stoppage",
  reason: "Stoppage reason",
  optionalReason: "Optional stoppage reason",
  noReason: "No reason",
  reasonRunning: "Reason is optional. The stoppage is already running.",
  updateReason: "Update reason",
  attachReason: "Attach reason",
  phases: {
    READY: "Before kickoff",
    FIRST_HALF: "First half",
    HALF_TIME: "Half time",
    SECOND_HALF: "Second half",
    ET_FIRST_HALF: "Extra time · first half",
    ET_HALF_TIME: "Extra time · half time",
    ET_SECOND_HALF: "Extra time · second half",
    FULL_TIME: "Full time",
  },
  reasons: {
    INJURY: "Injury",
    SUBSTITUTION: "Substitution",
    DISCIPLINE: "Discipline",
    TIME_WASTING: "Time wasting",
    OTHER: "Other",
  },
  actions: { GOAL: "Goal", FOUL: "Foul", CARD: "Card", SUB: "Sub" },
};
export const liveRefereeArabic: typeof liveRefereeEnglish = {
  board: "لوحة الحكم",
  live: "مباشر",
  paused: "موقوف",
  score: "النتيجة",
  clock: "وقت الماتش",
  stopwatch: "حساب وقت التوقّف",
  keepsRunning: "وقت الماتش يواصل يحسب.",
  startStop: "ابدأ التوقّف",
  endStop: "وفّي التوقّف",
  record: "سجّل حدث",
  events: "أحداث الماتش",
  emptyEvents: "ما تسجّل حتى حدث توّا.",
  timeline: "آخر الأحداث أوّل",
  added: "الوقت بدل الضايع",
  emergency: "وقفة طارئة",
  resume: "كمّل الماتش",
  periods: "التحكّم في الأشواط",
  final: "صافرة النهاية",
  half: "صافرة بين الشوطين",
  extraHalf: "راحة الوقت الإضافي",
  interval: "الراحة بين الشوطين",
  waits: "تستنى صافرة الحكم باش ترجع اللعبة.",
  restart: "ابدأ الشوط الثاني",
  extraRestart: "ابدأ الشوط الإضافي الثاني",
  announce: "أعلن",
  minus: "نحّي دقيقة",
  plus: "زيد دقيقة",
  minimum: "على الأقل",
  logged: "وقت التوقّف المسجّل",
  reason: "سبب التوقّف",
  optionalReason: "سبب التوقّف (اختياري)",
  noReason: "من غير سبب",
  reasonRunning: "الوقت قاعد يتحسب. السبب اختياري.",
  updateReason: "بدّل السبب",
  attachReason: "زيد السبب",
  phases: {
    READY: "قبل البداية",
    FIRST_HALF: "الشوط الأول",
    HALF_TIME: "بين الشوطين",
    SECOND_HALF: "الشوط الثاني",
    ET_FIRST_HALF: "الشوط الإضافي الأول",
    ET_HALF_TIME: "راحة الوقت الإضافي",
    ET_SECOND_HALF: "الشوط الإضافي الثاني",
    FULL_TIME: "وفى الماتش",
  },
  reasons: {
    INJURY: "إصابة",
    SUBSTITUTION: "تبديل",
    DISCIPLINE: "عقوبة",
    TIME_WASTING: "تضييع الوقت",
    OTHER: "سبب آخر",
  },
  actions: { GOAL: "ڨول", FOUL: "فاول", CARD: "كرت", SUB: "بدّل" },
};
