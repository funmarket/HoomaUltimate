import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import express, { type Request } from "express";
import {
  RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
  RIDE_DRIVER_REGISTRATION_SLOTS,
  RIDE_DRIVER_SAFETY_VERSION,
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
} from "@hooma/contracts/rides";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { buildMediaObjectKey } from "@hooma/media-processing";
import type { ObjectStorage, StoredObject, StoredObjectDescriptor } from "@hooma/storage";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import {
  createRideDriverCardAdminRouter,
  createRideDriverCardMemberRouter,
  createRideDriverCardPublicRouter,
} from "../apps/api/src/modules/rides/drivers/http/ride-driver-card.routes.js";
import { PrismaRideDriverProfileRepository } from "../apps/api/src/modules/rides/drivers/infrastructure/prisma-ride-driver-profile.repository.js";
import { createRideDriverProfilePhotoCleanupHandler } from "../apps/worker/src/rides/ride-driver-profile-photo-cleanup.js";
import { createRideDriverProfileMemberRouter } from "../apps/api/src/modules/rides/drivers/http/ride-driver-profile.routes.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride driver-profile tests");

const db = getDatabaseClient();
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  MEDIA_STORAGE_SCOPE: "development",
});

class MemoryStorage implements ObjectStorage {
  readonly objects = new Map<string, StoredObject>();
  readonly removed: string[] = [];
  beforeNextPut?: () => Promise<void>;
  beforeNextGet?: () => Promise<void>;

  async put(key: string, body: Uint8Array, contentType: string): Promise<StoredObjectDescriptor> {
    const beforePut = this.beforeNextPut;
    this.beforeNextPut = undefined;
    await beforePut?.();
    const value = { key, body: new Uint8Array(body), contentType, sizeBytes: body.byteLength };
    this.objects.set(key, value);
    return { key, contentType, sizeBytes: body.byteLength };
  }

  async get(key: string): Promise<StoredObject> {
    const value = this.objects.get(key);
    if (!value) throw new Error("missing media");
    const beforeGet = this.beforeNextGet;
    this.beforeNextGet = undefined;
    await beforeGet?.();
    return value;
  }

  async remove(key: string): Promise<void> {
    this.removed.push(key);
    this.objects.delete(key);
  }
}

test("a new driver can add photos before typing anything about the car", async () => {
  const container = createContainer(config, { objectStorage: new MemoryStorage() });
  const service = container.rideDriverProfileService;
  const user = await db.user.create({ data: {} });
  const png = new Uint8Array(
    await sharp({ create: { width: 24, height: 16, channels: 3, background: "#184a70" } })
      .png()
      .toBuffer(),
  );
  const photo = { contentType: "image/png", body: png };
  try {
    const first = await service.uploadRegistrationPhoto(user.id, "FACE", photo);
    assert.equal(first.profile, null);
    assert.equal(first.complete, false);
    assert.deepEqual(
      first.photos.map((item) => item.slot),
      ["FACE"],
    );
    assert.equal((await service.getMine(user.id)).profile, null);
    // The separate Offer photo still belongs to a saved vehicle.
    await assert.rejects(service.uploadPhoto(user.id, photo), /Save vehicle details/);
    await assert.rejects(service.requireDriverCard(user.id), /Create your Driver Card/);

    const named = await service.saveRegistrationDraft(user.id, {
      make: "Dacia",
      model: "Logan",
      year: null,
      color: null,
      registrationCountry: null,
      registrationPlate: null,
    });
    assert.equal(named.profile?.make, "Dacia");
    assert.equal(named.photos.length, 1, "the photo taken first is still there");
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

test("Ride default vehicle integrity, concurrent saves, private photo access and cleanup are Ride-owned", async () => {
  const repository = new PrismaRideDriverProfileRepository(db);
  const storage = new MemoryStorage();
  const container = createContainer(config, { objectStorage: storage });
  const service = container.rideDriverProfileService;
  const user = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  await db.platformRoleAssignment.create({ data: { userId: admin.id, role: "PLATFORM_ADMIN" } });
  const username = `ride-driver-${randomUUID().slice(0, 12)}`;
  await db.userPresentation.create({
    data: { userId: user.id, username, displayName: "Ride Driver", photoUrl: null },
  });
  const topicEvents: string[] = [];
  let requesterId: string | null = null;
  let offerId: string | null = null;
  let registeredOfferId: string | null = null;

  try {
    const saved = await Promise.all([
      repository.saveVehicle({
        userId: user.id,
        vehicleMake: "Dacia",
        vehicleModel: "Sandero",
        vehicleYear: 2023,
        vehicleColor: "White",
      }),
      repository.saveVehicle({
        userId: user.id,
        vehicleMake: "Toyota",
        vehicleModel: "Yaris",
        vehicleYear: null,
        vehicleColor: null,
      }),
    ]);
    assert.equal(saved.length, 2);
    const current = await repository.get(user.id);
    assert.ok(current);
    assert.ok(["Dacia", "Toyota"].includes(current.vehicleMake));
    assert.ok(current.createdAt instanceof Date);
    assert.ok(current.updatedAt instanceof Date);
    assert.equal(await repository.hasQualifyingDriverActivity(user.id), false);

    const requester = await db.user.create({ data: {} });
    requesterId = requester.id;
    const request = await db.rideRequest.create({
      data: {
        requesterUserId: requester.id,
        customDestinationLabel: "Airport",
        pickupAreaLabel: "Tunis",
        desiredDepartureAt: new Date(Date.now() + 60_000),
        passengerCount: 1,
        expiresAt: new Date(Date.now() + 120_000),
        status: "CANCELLED",
      },
    });
    const requestResponse = await db.rideRequestDriverResponse.create({
      data: {
        rideRequestId: request.id,
        driverUserId: user.id,
        status: "ACCEPTED",
        respondedAt: new Date(),
      },
    });
    assert.equal(await repository.hasQualifyingDriverActivity(user.id), true);

    for (const [contentType, sizeBytes] of [
      [null, 123],
      ["image/webp", null],
      [null, null],
    ] as const) {
      const invalidOwner = await db.user.create({ data: {} });
      const mediaId = randomUUID();
      const objectKey = `development/media/v1/ride-vehicle/${invalidOwner.id}/${mediaId}/master.webp`;
      try {
        await assert.rejects(
          () => db.$executeRaw`
            INSERT INTO "RideDriverProfile" (
              "userId", "vehicleMake", "vehicleModel", "photoMediaId", "photoObjectKey",
              "photoContentType", "photoSizeBytes", "createdAt", "updatedAt"
            ) VALUES (
              ${invalidOwner.id}, 'Dacia', 'Sandero', ${mediaId}, ${objectKey},
              ${contentType}, ${sizeBytes}, NOW(), NOW()
            )`,
          /RideDriverProfile_photo_metadata_check|check constraint/i,
          `photo metadata (${String(contentType)}, ${String(sizeBytes)}) must fail its CHECK constraint`,
        );
      } finally {
        await db.user.delete({ where: { id: invalidOwner.id } });
      }
    }

    const png = new Uint8Array(
      await sharp({ create: { width: 24, height: 16, channels: 3, background: "#184a70" } })
        .png()
        .toBuffer(),
    );
    const firstPhoto = await service.uploadPhoto(user.id, {
      contentType: "image/png",
      body: png,
    });
    assert.ok(firstPhoto.photoMediaId);
    const firstKey = buildMediaObjectKey({
      scope: "development",
      namespace: "RIDE_VEHICLE",
      ownerId: user.id,
      mediaId: firstPhoto.photoMediaId,
      variant: "master",
    });
    assert.deepEqual(await service.privatePhoto(user.id).then((value) => value.key), firstKey);

    const offer = await container.rideOfferService.createOffer(user.id, {
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: "Airport" },
      originAreaLabel: "Tunis",
      departureAt: new Date(Date.now() + 3_600_000).toISOString(),
      totalSeats: 1,
      vehicleMake: "Offer snapshot make",
      vehicleModel: "Offer snapshot model",
      vehicleYear: null,
      vehicleColor: null,
      note: null,
      waypoints: [],
    });
    offerId = offer.id;
    await service.copyPhotoToOffer(user.id, offer.id);
    const offerPhoto = await db.rideOfferVehiclePhoto.findUniqueOrThrow({
      where: { rideOfferId: offer.id },
    });
    assert.notEqual(offerPhoto.objectKey, firstKey);
    assert.ok(storage.objects.has(offerPhoto.objectKey));
    assert.equal(
      (await container.rideVehiclePhotoService.getPublicOfferVehiclePhoto(offer.id)).key,
      offerPhoto.objectKey,
      "the existing Ride Offer photo reader resolves the copied snapshot",
    );

    const app = express();
    app.use(express.json());
    const actors = { driver: user.id, other: requester.id, admin: admin.id };
    app.use((request: Request, _response, next) => {
      const actor = request.header("x-test-user") as keyof typeof actors | undefined;
      const userId = actor ? actors[actor] : user.id;
      (request as AuthenticatedRequest).auth = { userId } as AuthenticatedRequest["auth"];
      next();
    });
    app.use("/api/v1/rides", createRideDriverProfileMemberRouter(service));
    app.use(
      "/api/public/v1/rides",
      createRideDriverCardPublicRouter(container.rideDriverCardService),
    );
    app.use("/api/v1/rides", createRideDriverCardMemberRouter(container.rideDriverCardService));
    app.use(
      "/api/v1/admin/rides/driver-card",
      createRideDriverCardAdminRouter(container.rideDriverCardService, service),
    );
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const privateRead = await fetch(`${base}/api/v1/rides/driver-profile/photo`);
      assert.equal(privateRead.status, 200);
      assert.match(privateRead.headers.get("cache-control") ?? "", /private, no-store/);
      const privateBody = new Uint8Array(await privateRead.arrayBuffer());
      assert.equal(
        privateBody.byteLength,
        firstPhoto.photoMediaId ? storage.objects.get(firstKey)?.sizeBytes : 0,
      );
      /** The card on the driver's Passport, as a signed-out visitor or as a signed-in member. */
      const passportCard = async (signedIn = false) => {
        const response = await fetch(
          `${base}/api/${signedIn ? "v1" : "public/v1"}/rides/drivers/${username.toUpperCase()}/card`,
          { headers: { "x-test-user": "other" } },
        );
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        return (await response.json()).card;
      };
      const publicFront = () =>
        fetch(`${base}/api/public/v1/rides/drivers/${username}/card/photos/FRONT`);
      assert.equal(await passportCard(), null, "a vehicle alone is not a Driver Card");

      const location = `${base}/api/v1/rides/driver-profile/registration`;
      const details = {
        make: "Toyota",
        model: "Yaris",
        year: 2020,
        color: "White",
        registrationCountry: "FR",
        registrationPlate: "AB-123-CD",
        contactPhone: "+21620123456",
      };
      const draft = await service.saveRegistrationDraft(user.id, details);
      assert.equal(draft.profile?.photoMediaId, firstPhoto.photoMediaId);
      assert.equal(draft.complete, false);
      await assert.rejects(
        service.completeRegistration(user.id, {
          ...details,
          safetyVersion: RIDE_DRIVER_SAFETY_VERSION,
        }),
        /all six photos/,
      );
      const firstPrivate = await service.uploadRegistrationPhoto(user.id, "FRONT", {
        contentType: "image/png",
        body: png,
      });
      const front = firstPrivate.photos.find((photo) => photo.slot === "FRONT");
      assert.ok(front);
      await assert.rejects(
        service.uploadRegistrationPhoto(user.id, "FRONT", {
          contentType: "image/png",
          body: new Uint8Array([1, 2, 3]),
        }),
      );
      const reloaded = await fetch(location).then((response) => response.json());
      assert.equal(reloaded.registrationPlate, details.registrationPlate);
      assert.deepEqual(reloaded.photos, [front]);
      for (const slot of RIDE_DRIVER_REGISTRATION_SLOTS.slice(1)) {
        await service.uploadRegistrationPhoto(user.id, slot, {
          contentType: "image/png",
          body: png,
        });
      }
      const face = await fetch(`${location}/photos/FACE`);
      assert.equal(face.status, 200);
      assert.equal(face.headers.get("cache-control"), "private, no-store");
      await face.arrayBuffer();
      const denied = await fetch(`${location}/photos/FACE`, {
        headers: { "x-test-user": "other" },
      });
      assert.notEqual(denied.status, 200);
      await denied.arrayBuffer();
      const outsider = await fetch(location, { headers: { "x-test-user": "other" } }).then(
        (response) => response.json(),
      );
      assert.deepEqual(outsider.photos, []);
      assert.equal(outsider.registrationPlate, null);

      const done = await service.completeRegistration(user.id, {
        ...details,
        safetyVersion: RIDE_DRIVER_SAFETY_VERSION,
      });
      assert.equal(done.complete, true);
      assert.equal(done.safetyVersion, RIDE_DRIVER_SAFETY_VERSION);
      assert.ok(done.safetyAcceptedAt);
      assert.equal(
        await passportCard(),
        null,
        "a finished card stays hidden until its driver agrees",
      );
      assert.equal(await passportCard(true), null);
      const consent = await service.setDisplayPolicyConsent(
        user.id,
        RIDE_DRIVER_DISPLAY_POLICY_VERSION,
      );
      assert.equal(consent.displayPolicyVersion, RIDE_DRIVER_DISPLAY_POLICY_VERSION);
      const visitorCard = await passportCard();
      assert.equal(visitorCard.driver.username, username);
      assert.equal(visitorCard.registrationPlate, null, "the plate is for signed-in members");
      assert.deepEqual(visitorCard.displayPhotos, [], "no photo is approved yet");
      const memberCard = await passportCard(true);
      assert.equal(memberCard.registrationPlate, details.registrationPlate);
      assert.deepEqual(
        memberCard.displayPhotos.map((photo: { slot: string }) => photo.slot).sort(),
        ["FACE", "FRONT"],
      );
      assert.equal(JSON.stringify([visitorCard, memberCard]).includes(details.contactPhone), false);
      const memberFace = memberCard.displayPhotos.find(
        (photo: { slot: string }) => photo.slot === "FACE",
      );
      const memberFaceRead = await fetch(`${base}${memberFace.url}`);
      assert.equal(memberFaceRead.status, 200);
      await memberFaceRead.arrayBuffer();
      assert.equal((await publicFront()).status, 404);

      // Agreeing to the older policy covered accepted passengers only, never a public page.
      await db.rideDriverProfile.update({
        where: { userId: user.id },
        data: { displayPolicyVersion: "driver-display-v2" },
      });
      assert.equal(await passportCard(true), null);
      await service.setDisplayPolicyConsent(user.id, RIDE_DRIVER_DISPLAY_POLICY_VERSION);
      const adminBase = `${base}/api/v1/admin/rides/driver-card`;
      const adminHeaders = { "x-test-user": "admin" };
      const passengerHeaders = { "x-test-user": "other" };
      const reviewRevision = async (): Promise<string> => {
        const response = await fetch(`${adminBase}/display-review`, { headers: adminHeaders });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        const page = await response.json();
        const item = page.items.find((entry: { userId: string }) => entry.userId === user.id);
        assert.equal(item.registrationPlate, details.registrationPlate);
        return item.reviewRevision;
      };
      const evidenceUrl = (revision: string) =>
        `${adminBase}/display-review/${user.id}/evidence/FRONT?revision=${revision}`;
      const approve = (revision: string, headers = adminHeaders) =>
        fetch(`${adminBase}/display-review/${user.id}/FRONT/approve?revision=${revision}`, {
          method: "POST",
          headers: { ...headers, "content-type": "image/png" },
          body: Buffer.from(png),
        });
      const firstReview = await reviewRevision();
      const evidence = await fetch(evidenceUrl(firstReview), { headers: adminHeaders });
      assert.equal(evidence.status, 200);
      assert.equal(evidence.headers.get("cache-control"), "private, no-store");
      await evidence.arrayBuffer();
      assert.equal(
        (await fetch(evidenceUrl(firstReview), { headers: passengerHeaders })).status,
        403,
      );
      assert.equal((await approve(firstReview, passengerHeaders)).status, 403);

      // Replace the original after the service accepts the revision and before the locked adoption.
      storage.beforeNextPut = async () => {
        await service.uploadRegistrationPhoto(user.id, "FRONT", {
          contentType: "image/png",
          body: png,
        });
      };
      const staleApproval = await approve(firstReview);
      assert.equal(staleApproval.status, 409);
      assert.equal((await staleApproval.json()).error.code, "RIDE_DRIVER_DISPLAY_REVIEW_STALE");
      assert.equal(await db.rideDriverDisplayPhoto.count({ where: { userId: user.id } }), 0);
      assert.equal((await fetch(evidenceUrl(firstReview), { headers: adminHeaders })).status, 404);
      assert.equal((await approve(firstReview)).status, 409);

      const secondReview = await reviewRevision();
      assert.notEqual(secondReview, firstReview);
      assert.equal((await approve(secondReview)).status, 201);
      const replacedApproval = await db.rideDriverDisplayPhoto.findUniqueOrThrow({
        where: { userId_slot: { userId: user.id, slot: "FRONT" } },
      });
      await service.uploadRegistrationPhoto(user.id, "FRONT", {
        contentType: "image/png",
        body: png,
      });
      assert.equal(await db.rideDriverDisplayPhoto.count({ where: { userId: user.id } }), 0);
      const cleanupIntent = await db.outboxEvent.findFirstOrThrow({
        where: {
          topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
          aggregateId: user.id,
          payload: { path: ["mediaId"], equals: replacedApproval.mediaId },
        },
      });
      assert.deepEqual((cleanupIntent.payload as { variants: string[] }).variants, [
        "master",
        "card",
        "thumb",
      ]);
      assert.equal((await publicFront()).status, 404);
      assert.equal((await approve(await reviewRevision())).status, 201);
      const approvedFront = await db.rideDriverDisplayPhoto.findUniqueOrThrow({
        where: { userId_slot: { userId: user.id, slot: "FRONT" } },
      });
      const approvedCardKey = buildMediaObjectKey({
        scope: "development",
        namespace: "RIDE_VEHICLE",
        ownerId: user.id,
        mediaId: approvedFront.mediaId,
        variant: "card",
      });
      const visibleApprovedRead = await publicFront();
      assert.equal(visibleApprovedRead.status, 200);
      assert.match(visibleApprovedRead.headers.get("cache-control") ?? "", /private, no-store/);
      assert.deepEqual(
        new Uint8Array(await visibleApprovedRead.arrayBuffer()),
        storage.objects.get(approvedCardKey)?.body,
      );
      const completedAt = new Date();
      await db.rideOffer.update({
        where: { id: offer.id },
        data: { status: "COMPLETED", completedAt },
      });
      const participation = await db.rideParticipation.create({
        data: {
          rideOfferId: offer.id,
          passengerUserId: requester.id,
          seatCount: 1,
          status: "COMPLETED",
          requestedAt: new Date(completedAt.getTime() - 60_000),
          respondedAt: new Date(completedAt.getTime() - 30_000),
          completedAt,
        },
      });
      const cardContext = {
        kind: "OFFER_PARTICIPATION" as const,
        participationId: participation.id,
      };
      const passengerCard = await container.rideDriverCardService.card(requester.id, cardContext);
      assert.equal(passengerCard.registrationPlate, null);
      assert.deepEqual(passengerCard.displayPhotos, []);
      assert.equal(passengerCard.vehicle.source, "OFFER_SNAPSHOT");
      assert.equal(passengerCard.statistics.completedRides, null);
      assert.equal(passengerCard.statistics.confirmedReturningPassengers, null);
      assert.equal(passengerCard.canReport, true);
      await assert.rejects(
        container.rideDriverCardService.card(user.id, cardContext),
        /Driver Card is unavailable/,
      );
      const report = await container.rideDriverCardService.report(requester.id, cardContext, {
        category: "VEHICLE_MISMATCH",
        description: "The vehicle did not match the agreed Ride snapshot.",
      });
      assert.equal(report.status, "SUBMITTED");
      assert.equal(
        (
          await container.rideDriverCardService.report(requester.id, cardContext, {
            category: "OTHER",
            description: "A duplicate report should not be accepted.",
          })
        ).status,
        "ALREADY_SUBMITTED",
      );
      const reviewPage = await container.rideDriverCardService.adminReports(admin.id, null, 25);
      assert.equal(reviewPage.items.length, 1);
      assert.equal(reviewPage.items[0]?.category, "VEHICLE_MISMATCH");
      await container.rideDriverCardService.reviewReport(admin.id, reviewPage.items[0]!.id);
      assert.equal(
        (await container.rideDriverCardService.adminReports(admin.id, null, 25)).items.length,
        0,
      );
      const requestCardUrl = `${base}/api/v1/rides/driver-card/REQUEST_RESPONSE/${requestResponse.id}`;
      const requestReport = (headers: Record<string, string>) =>
        fetch(`${requestCardUrl}/reports`, {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({
            category: "HARASSMENT",
            description: "This private report belongs to the completed Request.",
          }),
        });
      assert.equal((await fetch(requestCardUrl, { headers: passengerHeaders })).status, 404);
      await db.rideRequest.update({ where: { id: request.id }, data: { status: "MATCHED" } });
      const matchedRequest = await fetch(requestCardUrl, { headers: passengerHeaders });
      assert.equal(matchedRequest.status, 200);
      assert.equal(matchedRequest.headers.get("cache-control"), "private, no-store");
      const matchedRequestCard = await matchedRequest.json();
      assert.equal(matchedRequestCard.registrationPlate, details.registrationPlate);
      assert.equal(matchedRequestCard.canReport, false);
      // The selfie has no approved copy, so the passenger gets the one the driver took.
      const cardPhoto = (slot: string): string =>
        matchedRequestCard.displayPhotos.find((photo: { slot: string }) => photo.slot === slot).url;
      const selfie = await fetch(`${base}${cardPhoto("FACE")}`, { headers: passengerHeaders });
      assert.equal(selfie.status, 200);
      assert.equal(selfie.headers.get("cache-control"), "private, no-store");
      await selfie.arrayBuffer();
      assert.equal((await fetch(`${base}${cardPhoto("FACE")}`)).status, 404);
      assert.equal(matchedRequestCard.verifiedDriver, false);

      // One completed ride and one the driver cancelled after accepting a passenger.
      assert.equal(matchedRequestCard.statistics.completionRate, 100);
      const cancelled = await db.rideOffer.create({
        data: {
          driverUserId: user.id,
          context: "GENERAL",
          customDestinationLabel: "Airport",
          originAreaLabel: "Tunis",
          departureAt: new Date(Date.now() - 3_600_000),
          totalSeats: 1,
          status: "CANCELLED",
          participations: {
            create: {
              passengerUserId: requester.id,
              seatCount: 1,
              status: "CANCELLED",
              cancelReason: "DRIVER",
              respondedAt: new Date(),
              cancelledAt: new Date(),
            },
          },
        },
      });
      const afterCancel = await container.rideDriverCardService.card(requester.id, {
        kind: "REQUEST_RESPONSE",
        responseId: requestResponse.id,
      });
      assert.equal(afterCancel.statistics.completionRate, 50);
      await db.rideOffer.delete({ where: { id: cancelled.id } });
      const approvedPhotoPath = cardPhoto("FRONT");
      const passengerPhoto = await fetch(`${base}${approvedPhotoPath}`, {
        headers: passengerHeaders,
      });
      assert.equal(passengerPhoto.status, 200);
      assert.equal(passengerPhoto.headers.get("cache-control"), "private, no-store");
      assert.deepEqual(
        new Uint8Array(await passengerPhoto.arrayBuffer()),
        storage.objects.get(approvedCardKey)?.body,
      );
      assert.equal((await fetch(`${base}${approvedPhotoPath}`)).status, 404);
      assert.equal((await requestReport(passengerHeaders)).status, 403);
      const unknownContext = requestCardUrl.replace("/REQUEST_RESPONSE/", "/UNKNOWN/");
      assert.equal((await fetch(unknownContext, { headers: passengerHeaders })).status, 400);

      storage.beforeNextGet = async () => {
        await service.setDisplayPolicyConsent(user.id, null);
      };
      assert.equal((await publicFront()).status, 404, "consent is checked again after the read");
      await service.setDisplayPolicyConsent(user.id, RIDE_DRIVER_DISPLAY_POLICY_VERSION);
      storage.beforeNextGet = async () => {
        await service.setDisplayPolicyConsent(user.id, null);
      };
      assert.equal(
        (await fetch(`${base}${approvedPhotoPath}`, { headers: passengerHeaders })).status,
        404,
      );
      const revoked = await fetch(requestCardUrl, { headers: passengerHeaders }).then((response) =>
        response.json(),
      );
      assert.equal(revoked.registrationPlate, null);
      assert.deepEqual(revoked.displayPhotos, []);
      assert.equal(
        (await fetch(`${base}${approvedPhotoPath}`, { headers: passengerHeaders })).status,
        404,
      );
      assert.equal(await passportCard(true), null);
      await service.setDisplayPolicyConsent(user.id, RIDE_DRIVER_DISPLAY_POLICY_VERSION);

      await db.rideRequest.update({ where: { id: request.id }, data: { status: "COMPLETED" } });
      assert.equal((await requestReport({})).status, 403);
      const receipts = await Promise.all([
        requestReport(passengerHeaders),
        requestReport(passengerHeaders),
      ]);
      for (const receipt of receipts) {
        assert.equal(receipt.status, 201);
        assert.equal(receipt.headers.get("cache-control"), "private, no-store");
      }
      assert.deepEqual(
        (await Promise.all(receipts.map((receipt) => receipt.json())))
          .map((receipt) => receipt.status)
          .sort(),
        ["ALREADY_SUBMITTED", "SUBMITTED"],
      );
      assert.equal(
        (await fetch(`${adminBase}/reports`, { headers: passengerHeaders })).status,
        403,
      );
      const requestReports = await (
        await fetch(`${adminBase}/reports`, { headers: adminHeaders })
      ).json();
      assert.equal(requestReports.items.length, 1);
      const [requestReportItem] = requestReports.items;
      assert.equal(requestReportItem.context.id, requestResponse.id);
      const reviewUrl = `${adminBase}/reports/${requestReportItem.id}/review`;
      assert.equal(
        (await fetch(reviewUrl, { method: "POST", headers: passengerHeaders })).status,
        403,
      );
      assert.equal((await fetch(reviewUrl, { method: "POST", headers: adminHeaders })).status, 200);
      assert.equal((await fetch(reviewUrl, { method: "POST", headers: adminHeaders })).status, 404);
      const reviewed = await db.rideDriverReport.findUniqueOrThrow({
        where: { id: requestReportItem.id },
      });
      assert.equal(reviewed.reviewedByUserId, admin.id);

      const visitorAfter = await passportCard();
      assert.equal(visitorAfter.registrationPlate, null);
      assert.deepEqual(visitorAfter.statistics, (await passportCard(true)).statistics);
      assert.equal(visitorAfter.statistics.completedRides, 2);
      await assert.rejects(
        container.rideVehiclePhotoService.getPublicOfferVehiclePhoto(offer.id),
        /not found/,
      );
      assert.equal(
        (
          await container.rideVehiclePhotoService.getAuthorizedOfferVehiclePhoto(
            requester.id,
            offer.id,
          )
        ).key,
        offerPhoto.objectKey,
      );
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }

    const secondPhoto = await service.uploadPhoto(user.id, {
      contentType: "image/png",
      body: png,
    });
    assert.ok(secondPhoto.photoMediaId);
    const secondKey = buildMediaObjectKey({
      scope: "development",
      namespace: "RIDE_VEHICLE",
      ownerId: user.id,
      mediaId: secondPhoto.photoMediaId,
      variant: "master",
    });
    assert.notEqual(firstKey, secondKey);
    const events = await db.outboxEvent.findMany({
      where: {
        topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
        aggregateId: user.id,
        availableAt: { lte: new Date() },
      },
    });
    const cleanup = createRideDriverProfilePhotoCleanupHandler(db, storage, "development");
    for (const event of events) {
      if (event.payload && typeof event.payload === "object" && "objectKey" in event.payload) {
        const key = String((event.payload as { objectKey: unknown }).objectKey);
        if (key === firstKey) {
          await cleanup(event);
          topicEvents.push(key);
        }
      }
    }
    assert.deepEqual(topicEvents, [firstKey]);
    assert.ok(storage.removed.includes(firstKey));
    assert.ok(storage.objects.has(secondKey));
    assert.ok(storage.objects.has(offerPhoto.objectKey));

    await service.deletePhoto(user.id);
    const deleteEvents = await db.outboxEvent.findMany({
      where: {
        topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
        aggregateId: user.id,
        availableAt: { lte: new Date() },
      },
    });
    const secondPhotoCleanup = deleteEvents.find(
      (event) =>
        event.payload &&
        typeof event.payload === "object" &&
        "objectKey" in event.payload &&
        event.payload.objectKey === secondKey,
    );
    assert.ok(secondPhotoCleanup, "default-photo deletion schedules its own cleanup intent");
    await cleanup(secondPhotoCleanup);
    assert.ok(storage.removed.includes(secondKey));
    assert.ok(storage.objects.has(offerPhoto.objectKey));
    assert.ok(requesterId);
    assert.equal(
      (
        await container.rideVehiclePhotoService.getAuthorizedOfferVehiclePhoto(
          requesterId,
          offer.id,
        )
      ).key,
      offerPhoto.objectKey,
      "replacing and deleting the default photo leave the Offer-owned snapshot readable",
    );

    const details = {
      make: "Toyota",
      model: "Yaris",
      year: 2020,
      color: "White",
      registrationCountry: "FR",
      registrationPlate: "AB-123-CD",
      contactPhone: "+21620123456",
    };
    const reviewedVehicle = (await service.getMine(user.id)).profile;
    assert.ok(reviewedVehicle);
    const registeredOffer = await container.rideOfferService.createOffer(user.id, {
      registeredVehicleReviewedAt: reviewedVehicle.updatedAt,
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: "Airport" },
      originAreaLabel: "Tunis",
      departureAt: new Date(Date.now() + 7_200_000).toISOString(),
      totalSeats: 1,
      vehicleMake: details.make,
      vehicleModel: details.model,
      vehicleYear: details.year,
      vehicleColor: details.color,
      waypoints: [],
    });
    registeredOfferId = registeredOffer.id;
    const matchedSeat = await db.rideParticipation.create({
      data: {
        rideOfferId: registeredOffer.id,
        passengerUserId: requesterId,
        seatCount: 1,
        status: "ACCEPTED",
        respondedAt: new Date(),
      },
    });
    const context = { kind: "OFFER_PARTICIPATION" as const, participationId: matchedSeat.id };
    const matched = await container.rideDriverCardService.card(requesterId, context);
    assert.equal(matched.registrationPlate, details.registrationPlate);
    assert.deepEqual(matched.displayPhotos.map((photo) => photo.slot).sort(), ["FACE", "FRONT"]);

    // A different plate on an otherwise identical car must never appear on the earlier Offer.
    const replacement = { ...details, registrationPlate: "ZZ-987-ZZ" };
    await service.saveRegistrationDraft(user.id, replacement);
    await service.completeRegistration(user.id, {
      ...replacement,
      safetyVersion: RIDE_DRIVER_SAFETY_VERSION,
    });
    await service.setDisplayPolicyConsent(user.id, RIDE_DRIVER_DISPLAY_POLICY_VERSION);
    const oldCommitment = await container.rideDriverCardService.card(requesterId, context);
    assert.equal(oldCommitment.registrationPlate, null);
    assert.deepEqual(oldCommitment.displayPhotos, []);
    await assert.rejects(
      db.user.delete({ where: { id: admin.id } }),
      /RideDriverReport_reviewedByUserId_fkey/,
    );
    await assert.rejects(container.rideDriverCardService.photo(requesterId, context, "FRONT"));
  } finally {
    await db.outboxEvent.deleteMany({
      where: {
        topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
        aggregateId: user.id,
      },
    });
    if (offerId) {
      await db.outboxEvent.deleteMany({
        where: {
          topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
          aggregateId: offerId,
        },
      });
      await db.rideOffer.delete({ where: { id: offerId } });
    }
    if (registeredOfferId) await db.rideOffer.delete({ where: { id: registeredOfferId } });
    await db.user.delete({ where: { id: user.id } });
    await db.user.delete({ where: { id: admin.id } });
    if (requesterId) await db.user.delete({ where: { id: requesterId } });
    await db.$disconnect();
  }
});
