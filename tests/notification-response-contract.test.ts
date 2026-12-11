import assert from "node:assert/strict";
import test from "node:test";
import { userNotificationPageSchema } from "@hooma/contracts/notifications";
import { whistleNotificationActionSchema } from "@hooma/contracts/whistle";

const notice = {
  id: "notice-1",
  type: "PITCH_BOOKING_PAYMENT_CONFIRMED",
  contextType: "PITCH_BOOKING",
  contextId: "booking-1",
  actionHref: "/pitch/bookings/booking-1",
  createdAt: "2026-12-10T12:00:00.000Z",
  readAt: null,
};

test("inbox accepts the existing booking destination and rejects unsafe or unrelated destinations", () => {
  const page = { unreadCount: 1, items: [notice], nextCursor: "cursor" };
  assert.equal(userNotificationPageSchema.parse(page).items[0]?.actionHref, notice.actionHref);

  for (const actionHref of [
    "//example.invalid/pitch/bookings/booking-1",
    "/pitch/bookings/%2e%2e",
    "/pitch/bookings/booking-2",
    "/pitch/booking-1",
  ]) {
    assert.equal(
      userNotificationPageSchema.safeParse({ ...page, items: [{ ...notice, actionHref }] }).success,
      false,
      actionHref,
    );
  }
});

test("private Whistle identity is accepted only in the supported action response", () => {
  const privateNotice = {
    ...notice,
    type: "RIDE_WHISTLE",
    contextType: "RIDE_REQUEST_RESPONSE",
    contextId: "response-1",
    actionHref: null,
  };
  assert.equal(
    userNotificationPageSchema.safeParse({ unreadCount: 1, items: [privateNotice] }).success,
    false,
  );
  const { contextId, ...inboxNotice } = privateNotice;
  assert.equal(
    userNotificationPageSchema.safeParse({ unreadCount: 1, items: [inboxNotice] }).success,
    true,
  );
  const action = {
    kind: "OPEN_WHISTLE",
    expiresAt: "2026-12-11T00:00:00.000Z",
    conversation: { kind: "RIDE_REQUEST_RESPONSE", contextId },
  };
  assert.deepEqual(whistleNotificationActionSchema.parse(action), action);
  assert.equal(
    whistleNotificationActionSchema.safeParse({
      ...action,
      conversation: { kind: "PITCH_BOOKING", contextId },
    }).success,
    false,
  );
});

test("every Team notification type is visible in the inbox through one Team-context list", async () => {
  const { teamContextNotificationTypes, userNotificationTypeSchema } =
    await import("@hooma/contracts/notifications");
  const teamTypes = userNotificationTypeSchema.options.filter((type) => type.startsWith("TEAM_"));
  assert.ok(teamTypes.length > 0);
  assert.deepEqual(
    teamTypes.filter((type) => !teamContextNotificationTypes.includes(type)),
    [],
  );
});
