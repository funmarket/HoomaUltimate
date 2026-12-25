import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import {
  RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
  notificationInboxClientView,
} from "@hooma/contracts/notifications";
import {
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  rideRequestCreateSchema,
  rideRequestUpdateSchema,
} from "@hooma/contracts/rides";
import { getDatabaseClient } from "@hooma/database";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { seedDriverCard } from "./helpers/ride-driver-card.js";
import { createRideLifecycleNotificationHandler } from "../apps/worker/src/notifications/ride-lifecycle-notification.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for the trip request test");

const db = getDatabaseClient();
const container = createContainer(
  loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: databaseUrl,
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: "integration-test-token",
    MEDIA_STORAGE_SCOPE: "development",
  }),
);

async function member(name: string) {
  const username = `${name}-${randomUUID().slice(0, 8)}`;
  const user = await db.user.create({
    data: { presentation: { create: { username, displayName: name } } },
  });
  return { id: user.id, username };
}

/** A finished Driver Card, shown on the driver's Passport or not. */
async function driverCard(userId: string, shown: boolean) {
  await seedDriverCard(db, userId);
  if (!shown) return;
  await db.rideDriverProfile.update({
    where: { userId },
    data: {
      displayPolicyVersion: RIDE_DRIVER_DISPLAY_POLICY_VERSION,
      displayPolicyAcceptedAt: new Date(),
    },
  });
}

test("a trip asked from one driver is seen and answered by that driver alone", async () => {
  const [passenger, driver, hiddenDriver, stranger] = await Promise.all(
    ["passenger", "driver", "hidden", "stranger"].map(member),
  );
  assert.ok(passenger && driver && hiddenDriver && stranger);
  await Promise.all([
    driverCard(driver.id, true),
    driverCard(hiddenDriver.id, false),
    driverCard(stranger.id, true),
  ]);
  const requests = container.rideRequestService;
  const responses = container.rideRequestResponseService;
  const trip = (username: string) =>
    rideRequestCreateSchema.parse({
      idempotencyKey: randomUUID(),
      destination: { type: "CUSTOM", customDestinationLabel: "Airport" },
      pickupAreaLabel: "Lac 2",
      desiredDepartureAt: new Date(Date.now() + 3_600_000).toISOString(),
      expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
      passengerCount: 2,
      note: null,
      audience: { scope: "DRIVER", username },
    });
  try {
    for (const username of [
      hiddenDriver.username,
      stranger.username.slice(0, 5),
      passenger.username,
    ])
      await assert.rejects(requests.createRequest(passenger.id, trip(username)), {
        code: "RIDE_REQUEST_DRIVER_NOT_AVAILABLE",
      });
    await assert.rejects(requests.createRequest(driver.id, trip(driver.username)), {
      code: "RIDE_REQUEST_DRIVER_NOT_AVAILABLE",
    });

    const request = await requests.createRequest(passenger.id, trip(driver.username.toUpperCase()));
    assert.deepEqual(request.audience, {
      scope: "DRIVER",
      driver: { displayName: "driver", username: driver.username },
    });

    // Only the two of them can open it; it never reaches a public list.
    const invited = await requests.getInvitedRequest(driver.id, request.id);
    assert.equal(invited.id, request.id);
    assert.equal("audience" in invited, false);
    for (const read of [
      () => requests.getInvitedRequest(stranger.id, request.id),
      () => requests.getPublicRequest(request.id),
    ])
      await assert.rejects(read, { code: "RIDE_REQUEST_NOT_FOUND" });
    const published = await requests.listPublicRequests({ limit: 50 });
    assert.equal(
      published.items.some((item) => item.id === request.id),
      false,
    );

    // The driver is told, and only the driver.
    const notice = await db.outboxEvent.findFirstOrThrow({
      where: {
        topic: RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
        payload: { path: ["contextId"], equals: request.id },
      },
    });
    const deliver = createRideLifecycleNotificationHandler(db);
    await deliver(notice);
    await deliver({
      ...notice,
      payload: { ...(notice.payload as object), recipientUserId: stranger.id },
    });
    const inbox = async (userId: string) =>
      (
        await container.userNotificationService.listForRecipient(userId, {
          view: notificationInboxClientView,
          category: "rides",
        })
      ).items;
    const [received] = await inbox(driver.id);
    assert.equal(received?.type, "RIDE_TRIP_REQUESTED");
    assert.equal(received?.actionHref, `/rides/requests/${request.id}`);
    assert.deepEqual(await inbox(stranger.id), []);

    // Who it was asked from is fixed.
    await assert.rejects(
      requests.updateRequest(
        passenger.id,
        request.id,
        rideRequestUpdateSchema.parse({ audience: { scope: "GLOBAL" } }),
      ),
    );
    assert.equal(
      rideRequestUpdateSchema.safeParse({ audience: { scope: "DRIVER", username: "x" } }).success,
      false,
    );
    await assert.rejects(responses.respond(stranger.id, request.id));
    // Marking it matched by hand would skip the driver's answer.
    await assert.rejects(requests.matchRequest(passenger.id, request.id));

    const response = await responses.respond(driver.id, request.id);
    await responses.accept(passenger.id, request.id, response.id);
    const matched = await requests.getMyRequest(passenger.id, request.id);
    assert.equal(matched.status, "MATCHED");
    const mineNow = await container.rideMineService.getMyRides(passenger.id, { state: "active" });
    assert.ok(mineNow.requests.items.some((item) => item.id === request.id));

    // A trip whose driver leaves HOOMA stays with its owner alone.
    const orphan = await requests.createRequest(passenger.id, trip(stranger.username));
    await db.user.delete({ where: { id: stranger.id } });
    assert.deepEqual((await requests.getMyRequest(passenger.id, orphan.id)).audience, {
      scope: "DRIVER",
      driver: null,
    });
    await assert.rejects(requests.getPublicRequest(orphan.id), { code: "RIDE_REQUEST_NOT_FOUND" });
  } finally {
    const mine = await db.rideRequest.findMany({
      where: { requesterUserId: passenger.id },
      select: { id: true },
    });
    for (const { id } of mine)
      await db.outboxEvent.deleteMany({
        where: { payload: { path: ["contextId"], equals: id } },
      });
    await db.user.deleteMany({
      where: { id: { in: [passenger, driver, hiddenDriver, stranger].map(({ id }) => id) } },
    });
  }
});
