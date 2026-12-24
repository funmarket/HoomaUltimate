import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_CLOCK,
  activeStoppageSeconds,
  announceAddedTime,
  assertEventsAllowed,
  clockSecondsAt,
  endFirstPeriod,
  endStoppage,
  fullTime,
  goalsFor,
  kickoff,
  startSecondHalf,
  startExtraTime,
  startStoppage,
} from "../apps/api/src/modules/officiating/domain/match-clock.js";
import { OfficiatingError } from "../apps/api/src/modules/officiating/domain/officiating-error.js";

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 13, 18, 0, 0) + seconds * 1000);

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof OfficiatingError) return error.code;
    throw error;
  }
  return "no-error";
}

test("kickoff anchors the clock and a reload recovers the same time", () => {
  const live = kickoff(EMPTY_CLOCK, at(0), true);
  assert.equal(clockSecondsAt(live, at(90)), 90);
  // A reload reads the persisted anchor; the same instant gives the same time, with no per-second write.
  const reloaded = { ...live };
  assert.equal(clockSecondsAt(reloaded, at(90)), 90);
  assert.equal(live.revision, 1);
});

test("kickoff needs both sides decided and cannot repeat", () => {
  assert.equal(
    code(() => kickoff(EMPTY_CLOCK, at(0), false)),
    "OFFICIATING_NOT_READY",
  );
  const live = kickoff(EMPTY_CLOCK, at(0), true);
  assert.equal(
    code(() => kickoff(live, at(5), true)),
    "OFFICIATING_INVALID_TRANSITION",
  );
});

test("a stoppage never pauses the running match clock", () => {
  const live = kickoff(EMPTY_CLOCK, at(0), true);
  const stopped = startStoppage(live, at(60));
  assert.equal(clockSecondsAt(stopped, at(60)), 60);
  assert.equal(
    clockSecondsAt(stopped, at(100)),
    100,
    "the clock keeps running during the stoppage",
  );
  assert.equal(activeStoppageSeconds(stopped, at(100)), 40);
  const ended = endStoppage(stopped, at(100));
  assert.equal(ended.firstHalfStoppageSeconds, 40);
  assert.equal(ended.secondHalfStoppageSeconds, 0);
  assert.equal(clockSecondsAt(ended, at(100)), 100);
});

test("stoppages cannot overlap and an end needs a running stoppage", () => {
  const live = kickoff(EMPTY_CLOCK, at(0), true);
  const stopped = startStoppage(live, at(10));
  assert.equal(
    code(() => startStoppage(stopped, at(12))),
    "OFFICIATING_STOPPAGE_CONFLICT",
  );
  assert.equal(
    code(() => endStoppage(live, at(12))),
    "OFFICIATING_STOPPAGE_CONFLICT",
  );
});

test("half-time freezes the first half and the second half resumes from it", () => {
  const live = announceAddedTime(kickoff(EMPTY_CLOCK, at(0), true), 4);
  const half = endFirstPeriod(live, at(45 * 60));
  assert.equal(half.phase, "HALF_TIME");
  assert.equal(half.announcedAddedMinutes, 4, "the announced minimum remains visible at half-time");
  assert.equal(clockSecondsAt(half, at(99999)), 45 * 60, "the clock is frozen at half-time");
  const second = startSecondHalf(half, at(60000));
  assert.equal(second.announcedAddedMinutes, 0, "the minimum resets only at explicit restart");
  assert.equal(clockSecondsAt(second, at(60060)), 45 * 60 + 60);
});

test("a period cannot end while a stoppage is running", () => {
  const live = kickoff(EMPTY_CLOCK, at(0), true);
  const stopped = startStoppage(live, at(30));
  assert.equal(
    code(() => endFirstPeriod(stopped, at(40))),
    "OFFICIATING_STOPPAGE_CONFLICT",
  );
});

test("full time never happens by itself: it is an explicit command", () => {
  const live = kickoff(EMPTY_CLOCK, at(0), true);
  const half = endFirstPeriod(live, at(2700));
  const second = startSecondHalf(half, at(3000));
  // The duration passes, but the phase only changes when the official whistles it.
  assert.equal(second.phase, "SECOND_HALF");
  const finished = fullTime(second, at(9000));
  assert.equal(finished.phase, "FULL_TIME");
  assert.equal(clockSecondsAt(finished, at(99999)), 2700 + 6000);
});

test("events are only allowed while play is live", () => {
  assert.equal(
    code(() => assertEventsAllowed(EMPTY_CLOCK)),
    "OFFICIATING_EVENT_NOT_ALLOWED",
  );
  const live = kickoff(EMPTY_CLOCK, at(0), true);
  assert.doesNotThrow(() => assertEventsAllowed(live));
  const half = endFirstPeriod(live, at(2700));
  assert.equal(
    code(() => assertEventsAllowed(half)),
    "OFFICIATING_EVENT_NOT_ALLOWED",
  );
});

test("added time is announced by the official during a running period", () => {
  const live = kickoff(EMPTY_CLOCK, at(0), true);
  assert.equal(announceAddedTime(live, 4).announcedAddedMinutes, 4);
  assert.equal(announceAddedTime(announceAddedTime(live, 4), 6).announcedAddedMinutes, 6);
  assert.equal(
    code(() => announceAddedTime(announceAddedTime(live, 4), 3)),
    "OFFICIATING_INVALID_TRANSITION",
  );
  assert.equal(
    code(() => announceAddedTime(EMPTY_CLOCK, 4)),
    "OFFICIATING_INVALID_TRANSITION",
  );
});

test("provisional score counts goals only, by side", () => {
  assert.deepEqual(
    goalsFor([
      { kind: "GOAL", side: "HOME" },
      { kind: "GOAL", side: "AWAY" },
      { kind: "GOAL", side: "HOME" },
      { kind: "FOUL", side: "AWAY" },
      { kind: "CARD", side: "HOME" },
    ]),
    { home: 2, away: 1 },
  );
});

test("announced time is retained per period through restart, reload and full time", () => {
  const first = announceAddedTime(kickoff(EMPTY_CLOCK, at(0), true), 4);
  const longer = announceAddedTime(endStoppage(startStoppage(first, at(2700)), at(2820)), 6);
  assert.equal(longer.firstHalfStoppageSeconds, 120);
  const halftime = endFirstPeriod(longer, at(3060));
  const second = startSecondHalf({ ...halftime }, at(3300));
  assert.equal(second.announcedAddedMinutes, 0);
  assert.equal(second.firstHalfAnnouncedAddedMinutes, 6);
  const final = fullTime(announceAddedTime(second, 3), at(6200));
  assert.equal(final.firstHalfAnnouncedAddedMinutes, 6);
  assert.equal(final.secondHalfAnnouncedAddedMinutes, 3);
  assert.equal(final.extraTimeFirstHalfAnnouncedAddedMinutes, null);
});

test("a legacy known active minimum can be retained without inventing other history", () => {
  const legacy = { ...kickoff(EMPTY_CLOCK, at(0), true), announcedAddedMinutes: 5 };
  const final = endFirstPeriod(legacy, at(2800));
  assert.equal(final.firstHalfAnnouncedAddedMinutes, 5);
  assert.equal(final.secondHalfAnnouncedAddedMinutes, null);
});

test("extra time preserves regulation and both extra-time announcements", () => {
  const rules = {
    halfDurationMinutes: 15,
    halfTimeMinutes: 5,
    mode: "STANDARD" as const,
    additionalSubstitution: false,
    shootoutInitialKicks: 5 as const,
  };
  const first = announceAddedTime(kickoff(EMPTY_CLOCK, at(0), true, rules), 2);
  const second = startSecondHalf(endFirstPeriod(first, at(2800)), at(3000));
  const regulation = fullTime(announceAddedTime(second, 3), at(5900));
  const extraFirst = announceAddedTime(startExtraTime(regulation, at(6000)), 1);
  const extraSecond = startSecondHalf(endFirstPeriod(extraFirst, at(6960)), at(7260));
  const finished = fullTime(announceAddedTime(extraSecond, 2), at(8280));
  assert.deepEqual(
    [
      finished.firstHalfAnnouncedAddedMinutes,
      finished.secondHalfAnnouncedAddedMinutes,
      finished.extraTimeFirstHalfAnnouncedAddedMinutes,
      finished.extraTimeSecondHalfAnnouncedAddedMinutes,
    ],
    [2, 3, 1, 2],
  );
});
