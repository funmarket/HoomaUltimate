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
  assert.equal(notificationInboxClientView, "20");
  assert.deepEqual(
    notificationTypesForView("13").filter((type) => type.startsWith("RIDE_")),
    ["RIDE_WHISTLE"],
  );
  assert.deepEqual(
    notificationTypesForView("14").filter((type) =>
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

  assert.ok(!notificationTypesForView("15").includes("RIDE_TRIP_REQUESTED"));
  assert.ok(notificationTypesForView("16").includes("RIDE_TRIP_REQUESTED"));
  assert.equal(
    notificationActionHref("RIDE_TRIP_REQUESTED", "RIDE_REQUEST_RESPONSE", "request-1"),
    "/rides/requests/request-1",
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

test("Tournament invitations link to exactly the entry and remain hidden in older inbox clients", () => {
  const type = "TOURNAMENT_TEAM_INVITED";
  const contextId = "cup-1:entry-2";
  const actionHref = "/tournaments/cup-1?entry=entry-2";
  const item = { ...notice, type, contextType: "TOURNAMENT", contextId, actionHref };
  assert.ok(!notificationTypesForView("14").includes(type));
  assert.ok(notificationTypesForView("15").includes(type));
  assert.equal(notificationActionHref(type, "TOURNAMENT", contextId), actionHref);
  assert.equal(notificationActionHref(type, "TEAM", contextId), null);
  assert.equal(notificationActionHref(type, "TOURNAMENT", "cup-1:../entry-2"), null);
  assert.equal(
    userNotificationPageSchema.safeParse({ unreadCount: 1, items: [item] }).success,
    true,
  );
  for (const href of [
    "/tournaments/cup-1?entry=entry-3",
    "/tournaments/cup-1?entry=entry-2&redirect=https://example.invalid",
  ]) {
    assert.equal(
      userNotificationPageSchema.safeParse({
        unreadCount: 1,
        items: [{ ...item, actionHref: href }],
      }).success,
      false,
    );
  }
});

test("a live settlement and a challenge without a result stay hidden in older inbox clients", () => {
  for (const type of ["ARENA_SETTLE_PROPOSED", "ARENA_NO_RESULT"] as const) {
    assert.ok(!notificationTypesForView("17").includes(type));
    assert.ok(notificationTypesForView("18").includes(type));
    assert.equal(notificationActionHref(type, "ARENA", "c1"), "/arena/challenges/c1");
  }
});

test("a challenge looking for an opponent stays hidden in older inbox clients", () => {
  for (const type of ["ARENA_OPEN_TAKEN", "ARENA_OPEN_CHOSEN"] as const) {
    assert.ok(!notificationTypesForView("18").includes(type));
    assert.ok(notificationTypesForView("19").includes(type));
  }
});

test("Venue booking notices preserve older inbox views and use the authorized booking workspace", () => {
  for (const type of [
    "VENUE_BOOKING_REQUESTED",
    "VENUE_BOOKING_UPDATED",
    "VENUE_BOOKING_WHISTLE",
  ] as const) {
    assert.equal(notificationTypesForView("19").includes(type), false);
    assert.equal(notificationTypesForView(notificationInboxClientView).includes(type), true);
    assert.equal(
      notificationActionHref(type, "VENUE_BOOKING", "booking-1"),
      "/athletes/venues/mine?booking=booking-1",
    );
    assert.equal(notificationActionHref(type, "PITCH_BOOKING", "booking-1"), null);
    assert.equal(notificationActionHref(type, "VENUE_BOOKING", "booking?other=1"), null);
  }
});

test("a joined player, an invited player, a Place owner and an instructor each get their own venue link", () => {
  for (const [type, context, href] of [
    ["VENUE_OPEN_MATCH_INVITED", "VENUE_BOOKING", "/athletes/venues/mine?match=row-1"],
    ["VENUE_OPEN_MATCH_UPDATED", "VENUE_BOOKING", "/athletes/venues/mine?match=row-1"],
    ["VENUE_HOST_REQUESTED", "VENUE_LISTING", "/athletes/venues/mine?hosting=row-1"],
    ["VENUE_HOST_DECIDED", "VENUE_LISTING", "/athletes/venues/mine?listing=row-1"],
  ] as const) {
    assert.equal(notificationTypesForView("19").includes(type), false);
    assert.equal(notificationActionHref(type, context, "row-1"), href);
  }
});
