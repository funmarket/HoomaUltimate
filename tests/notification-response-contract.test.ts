import assert from "node:assert/strict";
import test from "node:test";
import {
  notificationInboxClientView,
  notificationTypesForView,
  notificationActionHref,
  rideLifecycleNotificationSchema,
  rideLifecycleNotificationTypes,
  userNotificationPageSchema,
} from "@hooma/contracts/notifications";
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

test("Ride lifecycle notices use the new inbox view and authorized Ride destinations", () => {
  assert.equal(notificationInboxClientView, "13");
  assert.deepEqual(
    notificationTypesForView("12").filter((type) => type.startsWith("RIDE_")),
    ["RIDE_WHISTLE"],
  );
  assert.deepEqual(
    notificationTypesForView("13").filter((type) =>
      rideLifecycleNotificationTypes.includes(type as never),
    ),
    rideLifecycleNotificationTypes,
  );
  assert.equal(
    notificationActionHref("RIDE_DRIVER_SELECTED", "RIDE_REQUEST_RESPONSE", "request-1"),
    "/rides/requests/request-1",
  );
  assert.equal(
    notificationActionHref("RIDE_RESPONSE_REJECTED", "RIDE_REQUEST_RESPONSE", "request-1"),
    "/rides/mine",
  );
  assert.equal(
    notificationActionHref("RIDE_OFFER_PARTICIPATION_CHANGED", "RIDE", "offer-1"),
    "/rides/mine",
  );

  const metadataOnly = {
    type: "RIDE_OFFER_PARTICIPATION_CHANGED",
    contextType: "RIDE",
    contextId: "offer-1",
    recipientUserId: "passenger-1",
    actorUserId: "driver-1",
    transitionId: "participation-status-3",
    participationId: "participation-1",
    attemptNumber: 3,
    occurredAt: "2026-12-14T12:00:00.000Z",
  };
  assert.deepEqual(rideLifecycleNotificationSchema.parse(metadataOnly), metadataOnly);
  assert.equal(
    rideLifecycleNotificationSchema.safeParse({ ...metadataOnly, privateLocation: "hidden" })
      .success,
    false,
  );
});
