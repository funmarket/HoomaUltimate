import assert from "node:assert/strict";
import test from "node:test";
import type { CommunityCoachAuthorizer } from "../apps/api/src/modules/communities/application/community-coach.authorizer.js";
import type {
  EventAccessRecord,
  EventRepository,
  NoShowOutcome,
} from "../apps/api/src/modules/events/application/event.repository.js";
import { EventService } from "../apps/api/src/modules/events/application/event.service.js";
import { eventNoShowWindow } from "../apps/api/src/modules/events/domain/event-policy.js";

const HOUR = 60 * 60_000;
const code = (expected: string) => (error: unknown) =>
  error instanceof Error && "code" in error && error.code === expected;

function build(access: Partial<EventAccessRecord>, outcome: NoShowOutcome = "MARKED") {
  const calls: string[] = [];
  const record: EventAccessRecord = {
    communityId: "community-1",
    placeId: null,
    type: "PLAY",
    playVisibility: "OPEN",
    playFormat: "FIVE_V_FIVE",
    watchKind: null,
    createdByUserId: "creator",
    status: "PUBLISHED",
    startsAt: new Date(Date.now() - 3 * HOUR),
    endsAt: new Date(Date.now() - HOUR),
    entryFeeMinor: 0n,
    ...access,
  };
  const repository = {
    access: async () => record,
    markNoShow: async (_eventId: string, userId: string) => {
      calls.push(`mark:${userId}`);
      return outcome;
    },
    clearNoShow: async (_eventId: string, userId: string) => {
      calls.push(`clear:${userId}`);
      return "CLEARED" as const;
    },
    attendanceRoster: async () => [],
  } as unknown as EventRepository;
  const coaches = {
    requireCoach: async (_communityId: string, userId: string) => {
      if (userId !== "coach")
        throw Object.assign(new Error("no"), { code: "COMMUNITY_COACH_REQUIRED" });
    },
  } as unknown as CommunityCoachAuthorizer;
  const service = new EventService(repository, coaches, {} as never, {} as never);
  return { service, calls };
}

test("the reporting window runs from the end of the game for 24 hours", () => {
  const ends = new Date("2030-01-01T10:00:00Z");
  const window = eventNoShowWindow(new Date("2030-01-01T09:00:00Z"), ends);
  assert.equal(window.opensAt.toISOString(), ends.toISOString());
  assert.equal(window.closesAt.toISOString(), "2030-01-02T10:00:00.000Z");
  assert.equal(
    eventNoShowWindow(ends, null).opensAt.toISOString(),
    ends.toISOString(),
    "a game without an end uses its start",
  );
});

test("only the organizer may record a no-show; a coach or stranger may not", async () => {
  const { service, calls } = build({});
  await service.markNoShow("creator", "event-1", "p1");
  await assert.rejects(
    () => service.markNoShow("coach", "event-1", "p2"),
    code("EVENT_MANAGE_FORBIDDEN"),
  );
  await assert.rejects(
    () => service.markNoShow("stranger", "event-1", "p3"),
    code("EVENT_MANAGE_FORBIDDEN"),
  );
  assert.deepEqual(calls, ["mark:p1"]);
});

test("a no-show can only be recorded after the game ends and within 24 hours", async () => {
  const running = build({ endsAt: new Date(Date.now() + HOUR) });
  await assert.rejects(
    () => running.service.markNoShow("creator", "event-1", "p1"),
    code("EVENT_NO_SHOW_WINDOW_CLOSED"),
  );
  const old = build({ endsAt: new Date(Date.now() - 25 * HOUR) });
  await assert.rejects(
    () => old.service.markNoShow("creator", "event-1", "p1"),
    code("EVENT_NO_SHOW_WINDOW_CLOSED"),
  );
  await assert.rejects(
    () => old.service.clearNoShow("creator", "event-1", "p1"),
    code("EVENT_NO_SHOW_WINDOW_CLOSED"),
  );
  assert.deepEqual([...running.calls, ...old.calls], []);
});

test("an attended player is protected and Watch or cancelled games are not eligible", async () => {
  await assert.rejects(
    () => build({}, "ATTENDED").service.markNoShow("creator", "event-1", "p1"),
    code("RSVP_ALREADY_ATTENDED"),
  );
  await assert.rejects(
    () => build({}, "NOT_ELIGIBLE").service.markNoShow("creator", "event-1", "p1"),
    code("EVENT_NO_SHOW_NOT_ELIGIBLE"),
  );
  await assert.rejects(
    () => build({ type: "WATCH" }).service.markNoShow("creator", "event-1", "p1"),
    code("EVENT_NO_SHOW_NOT_ELIGIBLE"),
  );
  await assert.rejects(
    () => build({ status: "CANCELLED" }).service.markNoShow("creator", "event-1", "p1"),
    code("EVENT_NO_SHOW_NOT_ELIGIBLE"),
  );
});

test("the organiser view reports whether the window is open", async () => {
  const open = await build({}).service.attendance("creator", "event-1");
  assert.equal(open.window.open, true);
  const early = await build({ endsAt: new Date(Date.now() + HOUR) }).service.attendance(
    "creator",
    "event-1",
  );
  assert.equal(early.window.open, false);
});
