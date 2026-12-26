import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import type {
  PublicRideOffer,
  PublicRideMapLocation,
  PublicRideRequest,
  RideDestinationInput,
  RideMeetingPoint,
  RideMeetingPointInput,
  RideMineOffer,
  RideOfferCreateInput,
  RideOfferStatus,
  RideParticipation,
  RideParticipationStatus,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestStatus,
} from "@hooma/contracts/rides";
import type { RideMeetingPointRepository } from "../apps/api/src/modules/rides/trip/application/ride-meeting-point.repository.js";
import { RideMeetingPointService } from "../apps/api/src/modules/rides/trip/application/ride-meeting-point.service.js";
import type { RideParticipationRepository } from "../apps/api/src/modules/rides/matching/application/ride-participation.repository.js";
import type { ObjectStorage, StoredObject, StoredObjectDescriptor } from "@hooma/storage";
import type {
  RideOfferCreateRecord,
  RideOfferJourneyState,
  RideOfferListInput,
  RideOfferForOwnerRecord,
  RideOfferRepository,
  RideOfferUpdateRecord,
} from "../apps/api/src/modules/rides/offers/application/ride-offer.repository.js";
import type {
  RideCommunityMembershipReader,
  RideCommunitySummary,
} from "../apps/api/src/modules/rides/shared/application/ride-community-membership.reader.js";
import type {
  RideDestinationMapLocationReader,
  RideDestinationEventReference,
  RideDestinationPlaceReference,
  RideEventReferenceReader,
  RidePitchEligibilityReader,
  RidePlaceReferenceReader,
} from "../apps/api/src/modules/rides/shared/application/ride-reference.readers.js";
import type {
  RideRequestCreateRecord,
  RideRequestJourneyState,
  RideRequestListInput,
  RideRequestRepository,
  RideRequestUpdateRecord,
} from "../apps/api/src/modules/rides/requests/application/ride-request.repository.js";
import type {
  RideVehiclePhotoRecord,
  RideVehiclePhotoRepository,
} from "../apps/api/src/modules/rides/offers/application/ride-vehicle-photo.repository.js";
import type {
  UserPresentationReader,
  UserPresentationSummary,
} from "../apps/api/src/modules/identity/application/user-presentation.reader.js";
import { rideOfferUpdateSchema, rideRequestUpdateSchema } from "@hooma/contracts/rides";
import { RideJourneyValidator } from "../apps/api/src/modules/rides/shared/application/ride-journey.validator.js";
import { RideOfferService } from "../apps/api/src/modules/rides/offers/application/ride-offer.service.js";
import { RideRequestService } from "../apps/api/src/modules/rides/requests/application/ride-request.service.js";
import { RideParticipationService } from "../apps/api/src/modules/rides/matching/application/ride-participation.service.js";
import { RideLocationService } from "../apps/api/src/modules/rides/trip/application/ride-location.service.js";
import { RideVehiclePhotoService } from "../apps/api/src/modules/rides/offers/application/ride-vehicle-photo.service.js";
import type { LocationProvider } from "../apps/api/src/modules/geolocation/application/location-provider.js";
import {
  RideError,
  type RideErrorCode,
} from "../apps/api/src/modules/rides/shared/domain/ride-error.js";
import { RidePolicyError } from "../apps/api/src/modules/rides/shared/domain/ride-policy.js";

const now = new Date("2026-08-30T12:00:00.000Z").toISOString();
const futureExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const textDecoder = new TextDecoder();

test("Ride services derives driver identity and validates Event destination before creating an offer", async () => {
  const fixture = createServiceFixture();
  fixture.events.event = {
    id: "event-1",
    title: "Derby watch",
    startsAt: new Date(now),
    type: "PLAY",
    venue: null,
    status: "PUBLISHED",
  };

  const created = await fixture.offerService.createOffer("driver-1", {
    ...offerCreateInput(),
    destination: { type: "EVENT", eventId: "event-1" },
  });

  assert.equal(created.driverUserId, "driver-1");
  assert.equal(fixture.offers.createdDriverUserId, "driver-1");
  assert.deepEqual(fixture.events.resolvedEventIds, ["event-1"]);
});

test("Ride services rejects unavailable Event and Place destinations before repository writes", async () => {
  const fixture = createServiceFixture();
  await assertRideError(
    () =>
      fixture.offerService.createOffer("driver-1", {
        ...offerCreateInput(),
        destination: { type: "EVENT", eventId: "missing-event" },
      }),
    404,
    "RIDE_DESTINATION_EVENT_NOT_FOUND",
  );
  assert.equal(fixture.offers.createCalls, 0);

  fixture.events.event = {
    id: "event-2",
    title: "Cancelled watch",
    startsAt: new Date(now),
    type: "PLAY",
    venue: null,
    status: "CANCELLED",
  };
  await assertRideError(
    () =>
      fixture.offerService.createOffer("driver-1", {
        ...offerCreateInput(),
        destination: { type: "EVENT", eventId: "event-2" },
      }),
    404,
    "RIDE_DESTINATION_EVENT_NOT_FOUND",
  );
  assert.equal(fixture.offers.createCalls, 0);

  await assertRideError(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...requestCreateInput(),
        destination: { type: "PLACE", placeId: "missing-place" },
      }),
    404,
    "RIDE_DESTINATION_PLACE_NOT_FOUND",
  );
  assert.equal(fixture.requests.createCalls, 0);
});

test("Ride services validates Community Ride request audiences before repository writes", async () => {
  const fixture = createServiceFixture();

  await assertRideError(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...requestCreateInput(),
        audience: { scope: "COMMUNITY", selection: "ONE", communityId: "community-a" },
      }),
    403,
    "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
  );
  assert.equal(fixture.requests.createCalls, 0);

  fixture.communityMemberships.activeCommunityIds.add("community-a");
  await fixture.requestService.createRequest("requester-1", {
    ...requestCreateInput(),
    audience: { scope: "COMMUNITY", selection: "ONE", communityId: "community-a" },
  });
  assert.equal(fixture.requests.createCalls, 1);
});

test("Ride services rejects ALL_CURRENT when the requester has no active HOOMAs", async () => {
  const fixture = createServiceFixture();

  await assertRideError(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...requestCreateInput(),
        audience: { scope: "COMMUNITY", selection: "ALL_CURRENT" },
      }),
    409,
    "RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY",
  );
  assert.equal(fixture.requests.createCalls, 0);

  fixture.communityMemberships.communities = [
    { id: "community-a", name: "La Marsa HOOMA", slug: "la-marsa" },
  ];
  await fixture.requestService.createRequest("requester-1", {
    ...requestCreateInput(),
    audience: { scope: "COMMUNITY", selection: "ALL_CURRENT" },
  });
  assert.equal(fixture.requests.createCalls, 1);
});

test("Ride services authorizes Community Ride feed viewers through Community membership", async () => {
  const fixture = createServiceFixture();

  await assertRideError(
    () => fixture.requestService.listCommunityRequests("viewer-1", "community-a", { limit: 10 }),
    403,
    "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN",
  );

  fixture.communityMemberships.activeCommunityIds.add("community-a");
  const page = await fixture.requestService.listCommunityRequests("viewer-1", "community-a", {
    limit: 10,
  });
  assert.equal(page.items[0]?.id, "request-1");
});

test("Ride services derives requester identity and exposes request owner/public boundaries", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = {
    id: "place-1",
    name: "Cafe Tribune",
    city: "Tunis",
    houma: "Lac",
    status: "APPROVED",
  };

  const created = await fixture.requestService.createRequest("requester-1", {
    ...requestCreateInput(),
    destination: { type: "PLACE", placeId: "place-1" },
  });

  assert.equal(created.requesterUserId, "requester-1");
  assert.equal(fixture.requests.createdRequesterUserId, "requester-1");
  assert.deepEqual(fixture.places.resolvedPlaceIds, ["place-1"]);

  fixture.requests.ownerRequest = null;
  await assertRideError(
    () =>
      fixture.requestService.updateRequest("other-user", "request-1", { pickupAreaLabel: "Lac" }),
    403,
    "RIDE_REQUEST_MANAGE_FORBIDDEN",
  );
  assert.equal(fixture.requests.updateCalls, 0);
});

test("Ride services blocks status-only Mark matched for driver-selection Requests and keeps it for ordinary ones", async () => {
  const fixture = createServiceFixture();
  const matched = await fixture.requestService.matchRequest("requester-1", "request-1");
  assert.equal(matched?.status, "MATCHED");

  for (const covered of [
    { matchDayLeg: "TO_GAME" },
    { endpointPolicy: "CURRENT_LOCATION_PICKUP" },
  ]) {
    fixture.requests.ownerRequest = { ...ownerRequest(), ...covered } as RideRequestForOwner;
    await assert.rejects(
      () => fixture.requestService.matchRequest("requester-1", "request-1"),
      (error) =>
        error instanceof RideError && error.code === "RIDE_REQUEST_DRIVER_SELECTION_REQUIRED",
    );
  }
});

test("Ride services enforces offer owner authorization before mutation and status changes", async () => {
  const fixture = createServiceFixture();
  fixture.offers.ownerOffer = null;

  await assertRideError(
    () => fixture.offerService.updateOffer("intruder", "offer-1", { originAreaLabel: "Marsa" }),
    403,
    "RIDE_OFFER_MANAGE_FORBIDDEN",
  );
  assert.equal(fixture.offers.updateCalls, 0);

  await assertRideError(
    () => fixture.offerService.cancelOffer("intruder", "offer-1"),
    403,
    "RIDE_OFFER_MANAGE_FORBIDDEN",
  );
  assert.equal(fixture.offers.updateStatusCalls, 0);
});

test("Ride services maps Ride policy failures to stable RideError codes", async () => {
  const fixture = createServiceFixture();
  fixture.participations.requestError = new RidePolicyError(
    "RIDE_DRIVER_CANNOT_PARTICIPATE",
    "Ride driver cannot join their own offer as a passenger",
  );

  await assertRideError(
    () =>
      fixture.participationService.requestParticipation("driver-1", "offer-1", {
        seatCount: 1,
        termsVersion: 1,
      }),
    409,
    "RIDE_DRIVER_CANNOT_PARTICIPATE",
  );
});

test("Ride services sends driver participation responses through owner authorization", async () => {
  const fixture = createServiceFixture();

  const accepted = await fixture.participationService.acceptParticipation(
    "driver-1",
    "offer-1",
    "part-1",
  );
  assert.equal(accepted.status, "ACCEPTED");
  assert.deepEqual(fixture.participations.lastStatusInput, {
    rideOfferId: "offer-1",
    participationId: "part-1",
    actorUserId: "driver-1",
    status: "ACCEPTED",
  });

  fixture.participations.updateResult = null;
  await assertRideError(
    () => fixture.participationService.acceptParticipation("driver-1", "offer-1", "part-1"),
    409,
    "RIDE_PARTICIPATION_STATUS_NOT_CHANGED",
  );
});

test("Ride services restores a passenger participation from actor identity without profile data", async () => {
  const fixture = createServiceFixture();

  const restored = await fixture.participationService.getMyParticipation("passenger-1", "offer-1");

  assert.equal(restored.id, "part-1");
  assert.equal(restored.status, "ACCEPTED");
  assert.equal("passenger" in (restored as Record<string, unknown>), false);
  assert.equal("passengerPresentation" in (restored as Record<string, unknown>), false);
  assert.deepEqual(fixture.participations.lastPassengerLookup, {
    rideOfferId: "offer-1",
    passengerUserId: "passenger-1",
  });

  fixture.participations.passengerResult = null;
  await assertRideError(
    () => fixture.participationService.getMyParticipation("outsider", "offer-1"),
    404,
    "RIDE_PARTICIPATION_NOT_FOUND",
  );
});

test("Ride services enriches driver owner view through the injected identity reader", async () => {
  const fixture = createServiceFixture();
  fixture.offers.ownerOffer = {
    ...ownerOffer(),
    participations: [participation("REQUESTED")],
  };

  const ownerView = await fixture.offerService.getMyOffer("driver-1", "offer-1");

  assert.deepEqual(ownerView.participations[0]?.passenger, {
    displayName: "Passenger One",
    username: "passenger_1",
    photoUrl: null,
  });
  assert.deepEqual(fixture.userPresentations.lastUserIds, ["passenger-1"]);
});

test("Ride services allows driver/passenger cancellation only through repository authorization", async () => {
  const fixture = createServiceFixture();

  const cancelled = await fixture.participationService.cancelParticipation(
    "passenger-1",
    "offer-1",
    "part-1",
  );
  assert.equal(cancelled.status, "CANCELLED");
  assert.deepEqual(fixture.participations.lastStatusInput, {
    rideOfferId: "offer-1",
    participationId: "part-1",
    actorUserId: "passenger-1",
    status: "CANCELLED",
  });

  fixture.participations.updateResult = null;
  await assertRideError(
    () => fixture.participationService.cancelParticipation("outsider", "offer-1", "part-1"),
    403,
    "RIDE_PARTICIPATION_CANCEL_FORBIDDEN",
  );
});

test("Ride services keeps meeting points private to authorized Ride parties", async () => {
  const fixture = createServiceFixture();

  const saved = await fixture.meetingPointService.upsertMeetingPoint(
    "driver-1",
    "offer-1",
    "part-1",
    {
      label: "Gate 4",
      latitude: 36.8,
      longitude: 10.18,
    },
  );
  assert.equal(saved.label, "Gate 4");
  assert.deepEqual(fixture.meetingPoints.lastUpsertInput?.meetingPoint, {
    label: "Gate 4",
    latitude: 36.8,
    longitude: 10.18,
  });

  const visible = await fixture.meetingPointService.getMeetingPoint("passenger-1", "part-1");
  assert.equal(visible.label, "Gate 4");

  fixture.meetingPoints.authorizedResult = null;
  await assertRideError(
    () => fixture.meetingPointService.getMeetingPoint("outsider", "part-1"),
    403,
    "RIDE_MEETING_POINT_FORBIDDEN",
  );
});

test("Ride services opens a participation's private Whistle only to the parties the repository confirms", async () => {
  const fixture = createServiceFixture();

  await fixture.meetingPointService.requireParticipationWhistle("passenger-1", "part-1");
  assert.deepEqual(fixture.meetingPoints.lastCoordinationInput, {
    participationId: "part-1",
    viewerUserId: "passenger-1",
  });

  fixture.meetingPoints.coordinationAllowed = false;
  await assertRideError(
    () => fixture.meetingPointService.requireParticipationWhistle("other-passenger", "part-1"),
    403,
    "RIDE_PARTICIPATION_WHISTLE_FORBIDDEN",
  );
});

test("Ride services normalizes public list limits without hiding repository ownership", async () => {
  const fixture = createServiceFixture();

  await fixture.offerService.listPublicOffers({ limit: 999 });
  assert.equal(fixture.offers.lastListInput?.limit, 100);

  await fixture.requestService.listPublicRequests({ limit: 0 });
  assert.equal(fixture.requests.lastListInput?.limit, 1);
});

test("Ride services rejects corrupt vehicle photo bytes before storage or metadata adoption", async () => {
  const fixture = createServiceFixture();
  await assertRideError(
    () =>
      fixture.vehiclePhotoService.replaceOfferVehiclePhoto("driver-1", "offer-1", {
        contentType: "image/png",
        body: Uint8Array.of(1, 2, 3),
      }),
    415,
    "RIDE_VEHICLE_PHOTO_TYPE_INVALID",
  );
  assert.deepEqual(fixture.storage.putKeys, []);
  assert.deepEqual(fixture.storage.removedKeys, []);
  assert.deepEqual(fixture.vehiclePhotos.preparedUploads, []);
});

test("Ride services rejects a corrupt later WebP frame before storage effects", async () => {
  const fixture = createServiceFixture();
  const pixels = Buffer.alloc(8 * 8 * 3);
  pixels.fill(255, 0, 8 * 4 * 3);
  const body = await sharp(pixels, {
    raw: { width: 8, height: 8, channels: 3, pageHeight: 4 },
  })
    .webp({ lossless: true, loop: 0, delay: [100, 100] })
    .toBuffer();
  body[body.length - 1] ^= 255;
  await sharp(body, { failOn: "warning" }).stats();
  await assertRideError(
    () =>
      fixture.vehiclePhotoService.replaceOfferVehiclePhoto("driver-1", "offer-1", {
        contentType: "image/webp",
        body,
      }),
    415,
    "RIDE_VEHICLE_PHOTO_TYPE_INVALID",
  );
  assert.deepEqual(fixture.storage.putKeys, []);
  assert.deepEqual(fixture.storage.removedKeys, []);
  assert.deepEqual(fixture.vehiclePhotos.preparedUploads, []);
});

test("Ride services preserves original valid image bytes and metadata for every supported format", async (t) => {
  for (const format of ["jpeg", "png", "webp"] as const) {
    const fixture = createServiceFixture();
    const body = await ridePhoto(format);
    const put = t.mock.method(fixture.storage, "put");
    const result = await fixture.vehiclePhotoService.replaceOfferVehiclePhoto(
      "driver-1",
      "offer-1",
      {
        contentType: `image/${format}`,
        body,
      },
    );
    assert.deepEqual(put.mock.calls[0]?.arguments[1], body);
    assert.equal(result.contentType, `image/${format}`);
    assert.equal(result.sizeBytes, body.byteLength);
    assert.match(fixture.storage.putKeys[0] ?? "", /^ride-offer-vehicles\/offer-1\//);
  }
});

test("Ride services persists reconciliation intent before writing vehicle photo bytes", async () => {
  const fixture = createServiceFixture();
  const body = await ridePhoto("png");
  fixture.storage.beforePut = (objectKey) => {
    assert.deepEqual(fixture.vehiclePhotos.preparedUploads, [
      {
        photoId: objectKey.split("/").at(-1),
        rideOfferId: "offer-1",
        objectKey,
      },
    ]);
  };

  await fixture.vehiclePhotoService.replaceOfferVehiclePhoto("driver-1", "offer-1", {
    contentType: "image/png",
    body,
  });

  assert.equal(fixture.vehiclePhotos.preparedUploads.length, 1);
});

test("Ride services rejects a storage descriptor that changes the planned object key", async () => {
  const fixture = createServiceFixture();
  fixture.storage.returnedKey = "ride-offer-vehicles/other-offer/unexpected-photo";
  const body = await ridePhoto("png");

  await assertRideError(
    () =>
      fixture.vehiclePhotoService.replaceOfferVehiclePhoto("driver-1", "offer-1", {
        contentType: "image/png",
        body,
      }),
    503,
    "RIDE_VEHICLE_PHOTO_UPLOAD_FAILED",
  );

  assert.equal(fixture.vehiclePhotos.replaceCalls, 0);
  assert.deepEqual(fixture.storage.removedKeys, []);
  assert.equal(fixture.vehiclePhotos.preparedUploads.length, 1);
});

async function ridePhoto(format: "jpeg" | "png" | "webp"): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp({
      create: { width: 20, height: 10, channels: 3, background: "#345678" },
    })
      .toFormat(format)
      .toBuffer(),
  );
}

test("Ride services cleans up uploaded vehicle photos when metadata persistence fails", async () => {
  const fixture = createServiceFixture();
  fixture.vehiclePhotos.replaceError = new Error("database unavailable after upload");
  const png = await ridePhoto("png");
  const webp = await ridePhoto("webp");

  await assertRideError(
    () =>
      fixture.vehiclePhotoService.replaceOfferVehiclePhoto("driver-1", "offer-1", {
        contentType: "image/png",
        body: png,
      }),
    503,
    "RIDE_VEHICLE_PHOTO_UPLOAD_FAILED",
  );

  assert.equal(fixture.storage.putKeys.length, 1);
  assert.match(fixture.storage.putKeys[0] ?? "", /^ride-offer-vehicles\/offer-1\//);
  assert.deepEqual(fixture.storage.removedKeys, fixture.storage.putKeys);
  assert.equal(fixture.vehiclePhotos.preparedUploads.length, 1);

  const scheduledFixture = createServiceFixture();
  scheduledFixture.vehiclePhotos.replaceError = new Error("database unavailable after upload");
  scheduledFixture.storage.failRemove = true;

  await assertRideError(
    () =>
      scheduledFixture.vehiclePhotoService.replaceOfferVehiclePhoto("driver-1", "offer-1", {
        contentType: "image/webp",
        body: webp,
      }),
    503,
    "RIDE_VEHICLE_PHOTO_UPLOAD_FAILED",
  );

  assert.deepEqual(scheduledFixture.storage.removedKeys, []);
  assert.equal(scheduledFixture.vehiclePhotos.preparedUploads.length, 1);
  assert.equal(
    scheduledFixture.vehiclePhotos.preparedUploads[0]?.objectKey,
    scheduledFixture.storage.putKeys[0],
  );
});

test("Ride services renders public and exact static Ride map previews through the server boundary", async () => {
  const fixture = createServiceFixture();

  const publicPreview = await fixture.locationService.getPublicOfferMapPreview("offer-1");
  assert.equal(publicPreview.contentType, "image/svg+xml");
  const publicPreviewBody = textDecoder.decode(publicPreview.body);
  assert.match(publicPreviewBody, /SCHEMATIC PREVIEW/);
  assert.match(publicPreviewBody, /Stade Olympique de Rades/);
  assert.doesNotMatch(publicPreviewBody, /36\.8/);
  assert.doesNotMatch(publicPreviewBody, /10\.18/);

  fixture.meetingPoints.authorizedResult = {
    id: "meeting-1",
    participationId: "part-1",
    label: "Gate 4",
    latitude: 36.8,
    longitude: 10.18,
    createdAt: now,
    updatedAt: now,
  };
  const exactPreview = await fixture.meetingPointService.getMeetingPointMapPreview(
    "passenger-1",
    "part-1",
  );
  assert.equal(exactPreview.contentType, "image/svg+xml");
  const exactPreviewBody = textDecoder.decode(exactPreview.body);
  assert.match(exactPreviewBody, /PRIVATE EXACT PREVIEW/);
  assert.match(exactPreviewBody, /Gate 4/);
  assert.match(exactPreviewBody, /36\.80000/);
  assert.match(exactPreviewBody, /10\.18000/);

  fixture.meetingPoints.authorizedResult = null;
  await assertRideError(
    () => fixture.meetingPointService.getMeetingPointMapPreview("outsider", "part-1"),
    403,
    "RIDE_MEETING_POINT_FORBIDDEN",
  );
});

test("Ride services keeps geographic maps in the frontend and uses labeled schematic API fallbacks", async () => {
  const provider = new FakeLocationProvider();
  const fixture = createServiceFixture(provider);

  const publicPreview = await fixture.locationService.getPublicOfferMapPreview("offer-1");
  assert.equal(publicPreview.contentType, "image/svg+xml");
  assert.match(textDecoder.decode(publicPreview.body), /SCHEMATIC PREVIEW/);

  fixture.meetingPoints.authorizedResult = {
    id: "meeting-1",
    participationId: "part-1",
    label: "Gate 4",
    latitude: 36.8,
    longitude: 10.18,
    createdAt: now,
    updatedAt: now,
  };
  const exactPreview = await fixture.meetingPointService.getMeetingPointMapPreview(
    "passenger-1",
    "part-1",
  );
  assert.equal(exactPreview.contentType, "image/svg+xml");
  assert.match(textDecoder.decode(exactPreview.body), /PRIVATE EXACT PREVIEW/);
});

test("Ride services exposes public destination coordinates only through the map projection", async () => {
  const fixture = createServiceFixture();
  fixture.mapLocations.location = {
    label: "Public stadium",
    latitude: 36.8,
    longitude: 10.18,
  };

  assert.deepEqual(await fixture.locationService.getPublicOfferMapLocation("offer-1"), {
    label: "Public stadium",
    latitude: 36.8,
    longitude: 10.18,
  });
  assert.equal("latitude" in (await fixture.offerService.getPublicOffer("offer-1")), false);
});

test("Ride services reports unavailable geocoding instead of returning a successful empty search", async () => {
  const fixture = createServiceFixture();
  await assert.rejects(
    fixture.locationService.searchRideLocations("Tunis"),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
  );
  await assert.rejects(
    fixture.locationService.reverseRideLocation(36, 10),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_LOCATION_PROVIDER_UNAVAILABLE",
  );
});

test("Ride services reverse lookups bypass the provider cache so private pickup coordinates are not cached", async () => {
  const calls: Array<{ latitude: number; longitude: number; bypassCache?: true }> = [];
  const provider: LocationProvider = {
    async searchLocations() {
      return [];
    },
    async reverseLocation(coordinates, options) {
      calls.push({ ...coordinates, ...(options?.bypassCache ? { bypassCache: true } : {}) });
      return null;
    },
  };
  const fixture = createServiceFixture(provider);
  await fixture.locationService.reverseRideLocation(36.8, 10.2);
  assert.deepEqual(calls, [{ latitude: 36.8, longitude: 10.2, bypassCache: true }]);
});

test("Ride services forwards the viewer's display languages to the location provider", async () => {
  const seen: Array<readonly string[] | undefined> = [];
  const provider: LocationProvider = {
    async searchLocations(_query, options) {
      seen.push(options?.languages);
      return [];
    },
    async reverseLocation(_coordinates, options) {
      seen.push(options?.languages);
      return null;
    },
  };
  const fixture = createServiceFixture(provider);
  await fixture.locationService.searchRideLocations("Tunis", ["ar", "fr"]);
  await fixture.locationService.reverseRideLocation(36.8, 10.2, ["ar", "fr"]);
  assert.deepEqual(seen, [
    ["ar", "fr"],
    ["ar", "fr"],
  ]);
});

test("Ride services returns map not-found when the repeatable-read destination reader has no public Offer", async () => {
  const fixture = createServiceFixture();
  fixture.mapLocations.missing = true;
  await assert.rejects(
    fixture.locationService.getPublicOfferMapLocation("offer-1"),
    (error: unknown) => error instanceof RideError && error.code === "RIDE_OFFER_NOT_FOUND",
  );
});

test("Ride services returns no public map location when a destination has no canonical coordinates", async () => {
  const fixture = createServiceFixture();
  assert.equal(await fixture.locationService.getPublicOfferMapLocation("offer-1"), null);
});

test("Match Day To The Game destination accepts only Watch Events, approved pitches and stadiums with coordinates", async () => {
  const fixture = createServiceFixture();
  const toGame = { ...requestCreateInput(), matchDayLeg: "TO_GAME" as const };

  fixture.events.event = watchEvent({ id: "play-1", type: "PLAY" });
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...toGame,
        destination: { type: "EVENT", eventId: "play-1" },
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_MATCH_DAY_DESTINATION_NOT_ELIGIBLE",
  );
  fixture.events.event = watchEvent();
  await fixture.requestService.createRequest("requester-1", {
    ...toGame,
    destination: { type: "EVENT", eventId: "watch-1" },
  });
  assert.equal(fixture.requests.createCalls, 1);
  assert.equal(fixture.requests.lastCreateInput?.matchDayLeg, "TO_GAME");

  fixture.places.place = placeReference({ id: "place-x" });
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...toGame,
        destination: { type: "PLACE", placeId: "place-x" },
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_MATCH_DAY_DESTINATION_NOT_ELIGIBLE",
  );
  fixture.pitches.approvedPitchPlaceIds.add("place-x");
  await fixture.requestService.createRequest("requester-1", {
    ...toGame,
    destination: { type: "PLACE", placeId: "place-x" },
  });
  assert.deepEqual(fixture.pitches.checkedPlaceIds, ["place-x", "place-x"]);

  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...toGame,
        destination: {
          type: "CUSTOM",
          customDestinationLabel: "Stade",
          latitude: null,
          longitude: null,
        },
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_MATCH_DAY_COORDINATES_REQUIRED",
  );
  await fixture.requestService.createRequest("requester-1", {
    ...toGame,
    destination: {
      type: "CUSTOM",
      customDestinationLabel: "Stade",
      latitude: 36.8,
      longitude: 10.2,
    },
  });
  assert.equal(fixture.requests.createCalls, 3);
});

test("Match Day Off The Game pickup resolves a pitch Place server-side and stores its canonical point", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = placeReference({ id: "pitch-place" });
  fixture.pitches.approvedPitchPlaceIds.add("pitch-place");

  await fixture.requestService.createRequest("requester-1", {
    ...requestCreateInput(),
    matchDayLeg: "OFF_GAME",
    // The client-sent point is ignored: the pickup is the canonical Place.
    pickupLocation: { type: "PLACE", placeId: "pitch-place" },
  });

  assert.deepEqual(fixture.requests.lastCreateInput?.pickupLocation, {
    label: "Stade X, Ariana",
    latitude: 36.8,
    longitude: 10.2,
  });
  assert.equal(fixture.requests.lastCreateInput?.pickupPlaceId, "pitch-place");
  assert.equal(fixture.requests.lastCreateInput?.pickupEventId, null);
});

test("Match Day Off The Game rejects missing, non-pitch and unmapped pickups before writing", async () => {
  const fixture = createServiceFixture();
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...requestCreateInput(),
        matchDayLeg: "OFF_GAME",
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_MATCH_DAY_PICKUP_REQUIRED",
  );
  fixture.places.place = placeReference({ id: "lounge" });
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...requestCreateInput(),
        matchDayLeg: "OFF_GAME",
        pickupLocation: { type: "PLACE", placeId: "lounge" },
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_MATCH_DAY_PICKUP_NOT_ELIGIBLE",
  );
  fixture.places.place = placeReference({ id: "pitch-unmapped", latitude: null, longitude: null });
  fixture.pitches.approvedPitchPlaceIds.add("pitch-unmapped");
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...requestCreateInput(),
        pickupLocation: { type: "PLACE", placeId: "pitch-unmapped" },
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_PICKUP_REFERENCE_WITHOUT_COORDINATES",
  );
  assert.equal(fixture.requests.createCalls, 0);
});

const teams = { teamA: "Espérance", teamB: "Club Africain" };
const stadiumDestination = {
  type: "CUSTOM" as const,
  customDestinationLabel: "Stade",
  latitude: 36.8,
  longitude: 10.2,
};
const teamsNotAllowed = (error: unknown) =>
  error instanceof RideError && error.code === "RIDE_TEAMS_STADIUM_ONLY";

test("Match Day teams are stored for a stadium in either direction, and stay optional", async () => {
  const fixture = createServiceFixture();
  const stadiumRide = {
    ...requestCreateInput(),
    matchDayLeg: "TO_GAME" as const,
    destination: stadiumDestination,
  };
  await fixture.requestService.createRequest("requester-1", { ...stadiumRide, teams });
  assert.deepEqual(fixture.requests.lastCreateInput?.teams, teams);

  await fixture.requestService.createRequest("requester-1", {
    ...requestCreateInput(),
    matchDayLeg: "OFF_GAME",
    pickupLocation: { label: "Stade, Gate 4", latitude: 36.8, longitude: 10.2 },
    teams,
  });
  assert.deepEqual(fixture.requests.lastCreateInput?.teams, teams);

  // The live form does not send teams yet, so a stadium ride without them is still accepted.
  await fixture.requestService.createRequest("requester-1", stadiumRide);
  assert.equal(fixture.requests.lastCreateInput?.teams ?? null, null);
});

test("Match Day teams are refused on a pitch, a watch Event and an ordinary ride before writing", async () => {
  const fixture = createServiceFixture();
  fixture.events.event = watchEvent();
  fixture.places.place = placeReference({ id: "pitch-place" });
  fixture.pitches.approvedPitchPlaceIds.add("pitch-place");
  const rides = [
    { matchDayLeg: "TO_GAME", destination: { type: "PLACE", placeId: "pitch-place" } },
    { matchDayLeg: "TO_GAME", destination: { type: "EVENT", eventId: "watch-1" } },
    // A stadium-looking destination is not the restricted end of an Off The Game ride.
    {
      matchDayLeg: "OFF_GAME",
      destination: stadiumDestination,
      pickupLocation: { type: "PLACE", placeId: "pitch-place" },
    },
    { context: "GENERAL", destination: stadiumDestination },
  ] as const;
  for (const ride of rides) {
    await assert.rejects(
      () =>
        fixture.requestService.createRequest("requester-1", {
          ...requestCreateInput(),
          ...ride,
          teams,
        }),
      teamsNotAllowed,
    );
  }
  assert.equal(fixture.requests.createCalls, 0);
});

test("editing keeps, replaces or clears the teams with the stadium they belong to", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = placeReference({ id: "pitch-place" });
  fixture.pitches.approvedPitchPlaceIds.add("pitch-place");
  fixture.requests.journeyState = {
    context: "MATCHDAY",
    matchDayLeg: "TO_GAME",
    endpointPolicy: null,
    destination: stadiumDestination,
    pickup: null,
  };
  const edit = (input: Parameters<typeof fixture.requestService.updateRequest>[2]) =>
    fixture.requestService.updateRequest("requester-1", "request-1", input);

  await edit({ note: "Gate 4" });
  assert.equal(fixture.requests.lastUpdateInput?.teams, undefined, "an unrelated edit keeps them");

  await edit({ teams });
  assert.deepEqual(fixture.requests.lastUpdateInput?.teams, teams);

  const pitch = { type: "PLACE" as const, placeId: "pitch-place" };
  await edit({ destination: pitch });
  assert.equal(fixture.requests.lastUpdateInput?.teams, null, "leaving the stadium clears them");

  const updates = fixture.requests.updateCalls;
  await assert.rejects(() => edit({ destination: pitch, teams }), teamsNotAllowed);
  assert.equal(fixture.requests.updateCalls, updates);
});

test("the teams contract needs two different, readable names", () => {
  const parse = (value: unknown) => rideRequestUpdateSchema.safeParse({ teams: value });
  const parsed = parse({ teamA: "  Espérance ", teamB: "Club Africain" });
  assert.deepEqual(parsed.data?.teams, teams, "names are trimmed");
  for (const invalid of [
    { teamA: "Espérance" },
    { teamA: "Espérance", teamB: "   " },
    { teamA: "Espérance", teamB: "espérance " },
    { teamA: "Espérance", teamB: "x".repeat(61) },
  ]) {
    assert.equal(parse(invalid).success, false, JSON.stringify(invalid));
  }
  assert.equal(parse(null).data?.teams, null, "an edit may take the names away");
});

test("ordinary rides keep client coordinates and skip Match Day and pitch checks", async () => {
  const fixture = createServiceFixture();
  const pickupLocation = { label: "Lac 2", latitude: 36.8, longitude: 10.2 };
  await fixture.requestService.createRequest("requester-1", {
    ...requestCreateInput(),
    context: "GENERAL",
    pickupLocation,
  });

  assert.deepEqual(fixture.requests.lastCreateInput?.pickupLocation, pickupLocation);
  assert.equal(fixture.requests.lastCreateInput?.pickupPlaceId, null);
  assert.equal(fixture.requests.lastCreateInput?.pickupEventId, null);
  assert.deepEqual(fixture.pitches.checkedPlaceIds, []);
});

test("Match Day direction requires the MATCHDAY context and is immutable on edit", async () => {
  const fixture = createServiceFixture();
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...requestCreateInput(),
        context: "GENERAL",
        matchDayLeg: "TO_GAME",
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_MATCH_DAY_CONTEXT_REQUIRED",
  );

  // The contract rejects any attempt to set, change or remove the leg on update.
  assert.equal(rideRequestUpdateSchema.safeParse({ matchDayLeg: null }).success, false);
  assert.equal(rideRequestUpdateSchema.safeParse({ matchDayLeg: "OFF_GAME" }).success, false);
  assert.equal(rideOfferUpdateSchema.safeParse({ matchDayLeg: "TO_GAME" }).success, false);
  assert.equal(rideRequestUpdateSchema.safeParse({ note: "Ask at the gate" }).success, true);

  // The service refuses to move an established leg out of MATCHDAY, even via context.
  fixture.requests.journeyState = {
    context: "MATCHDAY",
    matchDayLeg: "TO_GAME",
    endpointPolicy: null,
    destination: {
      type: "CUSTOM",
      customDestinationLabel: "Stadium",
      latitude: 36.8,
      longitude: 10.2,
    },
    pickup: null,
  };
  await assert.rejects(
    () => fixture.requestService.updateRequest("requester-1", "request-1", { context: "GENERAL" }),
    (error: unknown) => error instanceof RideError && error.code === "RIDE_MATCH_DAY_LEG_IMMUTABLE",
  );
  assert.equal(fixture.requests.updateCalls, 0);
});

test("editing a Match Day journey re-validates the stored pickup against current eligibility", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = placeReference({ id: "pitch-place" });
  fixture.requests.journeyState = {
    context: "MATCHDAY",
    matchDayLeg: "OFF_GAME",
    endpointPolicy: null,
    destination: {
      type: "CUSTOM",
      customDestinationLabel: "Stadium",
      latitude: 36.8,
      longitude: 10.2,
    },
    pickup: { type: "PLACE", placeId: "pitch-place" },
  };
  // The stored pitch is no longer approved, so an unrelated edit must not keep the restricted pickup.
  await assert.rejects(
    () => fixture.requestService.updateRequest("requester-1", "request-1", { note: "Updated" }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_MATCH_DAY_PICKUP_NOT_ELIGIBLE",
  );
  assert.equal(fixture.requests.updateCalls, 0);

  fixture.pitches.approvedPitchPlaceIds.add("pitch-place");
  await fixture.requestService.updateRequest("requester-1", "request-1", { note: "Updated" });
  assert.equal(fixture.requests.updateCalls, 1);
  assert.equal("pickupLocation" in (fixture.requests.lastUpdateInput ?? {}), false);
});

test("endpointPolicy is GENERAL-only and never combined with a Match Day leg", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = placeReference({ id: "place-x" });
  const toPlace = {
    ...requestCreateInput(),
    destination: { type: "PLACE" as const, placeId: "place-x" },
  };

  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...toPlace,
        context: "MATCHDAY",
        endpointPolicy: "HOOMA_PLACE_DESTINATION",
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_ENDPOINT_POLICY_CONTEXT_REQUIRED",
  );
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...toPlace,
        context: "MATCHDAY",
        matchDayLeg: "TO_GAME",
        endpointPolicy: "HOOMA_PLACE_DESTINATION",
      }),
    (error: unknown) => error instanceof RideError && error.code === "RIDE_JOURNEY_CONFLICT",
  );
  assert.equal(fixture.requests.createCalls, 0);

  await fixture.requestService.createRequest("requester-1", {
    ...toPlace,
    context: "GENERAL",
    endpointPolicy: "HOOMA_PLACE_DESTINATION",
  });
  assert.equal(fixture.requests.lastCreateInput?.endpointPolicy, "HOOMA_PLACE_DESTINATION");
  assert.equal(fixture.requests.createCalls, 1);
});

test("HOOMA Places destination policy accepts only canonical approved references", async () => {
  const fixture = createServiceFixture();
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...requestCreateInput(),
        context: "GENERAL",
        destination: customDestination(),
        endpointPolicy: "HOOMA_PLACE_DESTINATION",
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_HOOMA_PLACE_DESTINATION_NOT_ELIGIBLE",
  );
  assert.equal(fixture.requests.createCalls, 0);
});

test("HOOMA Places pickup policy requires an approved Place or Event, not a device point", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = placeReference({ id: "place-x" });
  const base = { ...requestCreateInput(), context: "GENERAL" as const };

  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...base,
        endpointPolicy: "HOOMA_PLACE_PICKUP",
        pickupLocation: { label: "Lac 2", latitude: 36.8, longitude: 10.2 },
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_HOOMA_PLACE_PICKUP_NOT_ELIGIBLE",
  );
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...base,
        endpointPolicy: "HOOMA_PLACE_PICKUP",
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_HOOMA_PLACE_PICKUP_NOT_ELIGIBLE",
  );
  assert.equal(fixture.requests.createCalls, 0);

  await fixture.requestService.createRequest("requester-1", {
    ...base,
    endpointPolicy: "HOOMA_PLACE_PICKUP",
    pickupLocation: { type: "PLACE", placeId: "place-x" },
  });
  assert.equal(fixture.requests.lastCreateInput?.endpointPolicy, "HOOMA_PLACE_PICKUP");
  assert.equal(fixture.requests.lastCreateInput?.pickupPlaceId, "place-x");
});

test("Pick Me Up policy requires the device point and rejects canonical references", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = placeReference({ id: "place-x" });
  const base = { ...requestCreateInput(), context: "GENERAL" as const };

  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...base,
        endpointPolicy: "CURRENT_LOCATION_PICKUP",
        pickupLocation: { type: "PLACE", placeId: "place-x" },
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_CURRENT_LOCATION_PICKUP_REQUIRED",
  );
  await assert.rejects(
    () =>
      fixture.requestService.createRequest("requester-1", {
        ...base,
        endpointPolicy: "CURRENT_LOCATION_PICKUP",
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_CURRENT_LOCATION_PICKUP_REQUIRED",
  );
  assert.equal(fixture.requests.createCalls, 0);

  await fixture.requestService.createRequest("requester-1", {
    ...base,
    endpointPolicy: "CURRENT_LOCATION_PICKUP",
    pickupLocation: { label: "Ma position", latitude: 36.8, longitude: 10.2 },
  });
  assert.equal(fixture.requests.lastCreateInput?.endpointPolicy, "CURRENT_LOCATION_PICKUP");
  assert.equal(fixture.requests.createCalls, 1);
});

test("endpointPolicy is immutable on update, unrelated edits keep the stored pickup, and replacement is explicit", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = placeReference({ id: "place-x" });
  // The contract never accepts a policy on update, even to restate it.
  assert.equal(
    rideRequestUpdateSchema.safeParse({ endpointPolicy: "CURRENT_LOCATION_PICKUP" }).success,
    false,
  );
  assert.equal(rideRequestUpdateSchema.safeParse({ endpointPolicy: null }).success, false);

  fixture.requests.journeyState = {
    context: "GENERAL",
    matchDayLeg: null,
    endpointPolicy: "CURRENT_LOCATION_PICKUP",
    destination: customDestination(),
    pickup: { label: "Ma position", latitude: 36.8, longitude: 10.2 },
  };
  await fixture.requestService.updateRequest("requester-1", "request-1", {
    note: "Ask at the gate",
  });
  assert.equal(fixture.requests.updateCalls, 1);
  assert.equal("pickupLocation" in (fixture.requests.lastUpdateInput ?? {}), false);

  // The service refuses to move the policy out of GENERAL.
  await assert.rejects(
    () => fixture.requestService.updateRequest("requester-1", "request-1", { context: "MATCHDAY" }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_ENDPOINT_POLICY_IMMUTABLE",
  );
  assert.equal(fixture.requests.updateCalls, 1);

  // An explicit replacement sends a fresh device point, which the policy validates.
  await fixture.requestService.updateRequest("requester-1", "request-1", {
    pickupLocation: { label: "Nouvelle position", latitude: 36.81, longitude: 10.21 },
  });
  assert.equal(fixture.requests.updateCalls, 2);
  await assert.rejects(
    () =>
      fixture.requestService.updateRequest("requester-1", "request-1", {
        pickupLocation: { type: "PLACE", placeId: "place-x" },
      }),
    (error: unknown) =>
      error instanceof RideError && error.code === "RIDE_CURRENT_LOCATION_PICKUP_REQUIRED",
  );
  assert.equal(fixture.requests.updateCalls, 2);
});

test("a stored HOOMA Places pickup stays eligible only while its canonical Place is", async () => {
  const fixture = createServiceFixture();
  fixture.places.place = null;
  fixture.requests.journeyState = {
    context: "GENERAL",
    matchDayLeg: null,
    endpointPolicy: "HOOMA_PLACE_PICKUP",
    destination: customDestination(),
    pickup: { type: "PLACE", placeId: "place-gone" },
  };
  await assert.rejects(
    () => fixture.requestService.updateRequest("requester-1", "request-1", { note: "Updated" }),
    (error: unknown) => error instanceof RideError && error.code === "RIDE_PICKUP_PLACE_NOT_FOUND",
  );
  assert.equal(fixture.requests.updateCalls, 0);
});

test("historical rides with no endpointPolicy edit without a policy", async () => {
  const fixture = createServiceFixture();
  fixture.requests.journeyState = {
    context: "GENERAL",
    matchDayLeg: null,
    endpointPolicy: null,
    destination: customDestination(),
    pickup: null,
  };
  await fixture.requestService.updateRequest("requester-1", "request-1", { note: "Updated" });
  assert.equal(fixture.requests.updateCalls, 1);
  assert.equal(fixture.requests.lastUpdateInput?.endpointPolicy, undefined);
});

test("partial Ride edits never inherit create defaults", () => {
  assert.deepEqual(rideRequestUpdateSchema.parse({ note: "Ask at the gate" }), {
    note: "Ask at the gate",
  });
  assert.deepEqual(rideOfferUpdateSchema.parse({ note: "Leaving after work" }), {
    note: "Leaving after work",
  });
});

function createServiceFixture(locationProvider: LocationProvider | null = null) {
  const offers = new FakeRideOfferRepository();
  const requests = new FakeRideRequestRepository();
  const participations = new FakeRideParticipationRepository();
  const meetingPoints = new FakeRideMeetingPointRepository();
  const events = new FakeRideEventReferenceReader();
  const places = new FakeRidePlaceReferenceReader();
  const communityMemberships = new FakeRideCommunityMembershipReader();
  const userPresentations = new FakeUserPresentationReader();
  const vehiclePhotos = new FakeRideVehiclePhotoRepository();
  const storage = new FakeObjectStorage();
  const mapLocations = new FakeRideDestinationMapLocationReader();
  const pitches = new FakeRidePitchEligibilityReader();
  const journey = new RideJourneyValidator(events, places, pitches);
  const offerService = new RideOfferService(
    offers,
    journey,
    userPresentations,
    communityMemberships,
  );
  const locationService = new RideLocationService(offerService, locationProvider, mapLocations);
  const vehiclePhotoService = new RideVehiclePhotoService(
    offers,
    offerService,
    vehiclePhotos,
    storage,
  );
  const requestService = new RideRequestService(requests, communityMemberships, journey, offers, {
    findTripDriver: async (username) => (username === "sami" ? "driver-1" : null),
  });
  const participationService = new RideParticipationService(offers, participations);
  const meetingPointService = new RideMeetingPointService(offers, meetingPoints);
  return {
    locationService,
    vehiclePhotoService,
    offerService,
    requestService,
    participationService,
    meetingPointService,
    offers,
    requests,
    participations,
    meetingPoints,
    events,
    places,
    communityMemberships,
    userPresentations,
    vehiclePhotos,
    storage,
    mapLocations,
    pitches,
  };
}

class FakeRideDestinationMapLocationReader implements RideDestinationMapLocationReader {
  public location: PublicRideMapLocation | null = null;
  public missing = false;

  async resolvePublicRideDestinationMapLocation() {
    if (this.missing) return null;
    const offer = publicOffer();
    const destinationLabel =
      offer.destination.type === "CUSTOM" ? offer.destination.label : "Public stadium";
    return {
      destinationLabel: this.location?.label ?? destinationLabel,
      originAreaLabel: offer.originAreaLabel,
      searchText: this.location?.label ?? destinationLabel,
      location: this.location,
    };
  }
}

class FakeLocationProvider implements LocationProvider {
  async searchLocations() {
    return [];
  }

  async reverseLocation() {
    return null;
  }
}

class FakeRideOfferRepository implements RideOfferRepository {
  public ownerOffer: RideOfferForOwnerRecord | null = ownerOffer();
  public publicOffer: PublicRideOffer | null = publicOffer();
  public createdDriverUserId: string | null = null;
  public createCalls = 0;
  public updateCalls = 0;
  public updateStatusCalls = 0;
  public lastCreateInput: RideOfferCreateRecord | null = null;
  public lastUpdateInput: RideOfferUpdateRecord | null = null;
  public journeyState: RideOfferJourneyState | null = {
    context: "MATCHDAY",
    matchDayLeg: null,
    destination: { type: "CUSTOM", customDestinationLabel: "Stadium" },
    pickup: null,
  };
  public lastListInput: RideOfferListInput | null = null;

  async listPublic(input: RideOfferListInput) {
    this.lastListInput = input;
    return { items: this.publicOffer ? [this.publicOffer] : [], nextCursor: null };
  }

  async listForDriver() {
    const offer: RideMineOffer | null = this.ownerOffer
      ? { ...this.ownerOffer, participationCount: this.ownerOffer.participations.length }
      : null;
    return { items: offer ? [offer] : [], nextCursor: null };
  }

  async getPublic() {
    return this.publicOffer;
  }

  async getForOwner() {
    return this.ownerOffer;
  }

  async getJourneyState() {
    return this.journeyState;
  }

  async findCreated() {
    return null;
  }

  async create(driverUserId: string, input: RideOfferCreateRecord) {
    this.createCalls += 1;
    this.createdDriverUserId = driverUserId;
    this.lastCreateInput = input;
    return { ...ownerOffer(), driverUserId };
  }

  async update(_rideOfferId: string, _driverUserId: string, input: RideOfferUpdateRecord) {
    this.updateCalls += 1;
    this.lastUpdateInput = input;
    return this.ownerOffer;
  }

  async updateStatus(_rideOfferId: string, _driverUserId: string, status: RideOfferStatus) {
    this.updateStatusCalls += 1;
    return this.ownerOffer ? { ...this.ownerOffer, status } : null;
  }
}

class FakeRideRequestRepository implements RideRequestRepository {
  public ownerRequest: RideRequestForOwner | null = ownerRequest();
  public publicRequest: PublicRideRequest | null = publicRequest();
  public createdRequesterUserId: string | null = null;
  public createCalls = 0;
  public updateCalls = 0;
  public lastListInput: RideRequestListInput | null = null;
  public lastCreateInput: RideRequestCreateRecord | null = null;
  public lastUpdateInput: RideRequestUpdateRecord | null = null;
  public journeyState: RideRequestJourneyState | null = {
    context: "MATCHDAY",
    matchDayLeg: null,
    endpointPolicy: null,
    destination: { type: "CUSTOM", customDestinationLabel: "Stadium" },
    pickup: null,
  };

  async listPublic(input: RideRequestListInput) {
    this.lastListInput = input;
    return { items: this.publicRequest ? [this.publicRequest] : [], nextCursor: null };
  }

  async listForRequester() {
    return { items: this.ownerRequest ? [this.ownerRequest] : [], nextCursor: null };
  }

  async listForCommunity() {
    return {
      items: this.publicRequest
        ? [{ ...this.publicRequest, href: `/rides/requests/${this.publicRequest.id}/manage` }]
        : [],
      nextCursor: null,
    };
  }

  async getPublic() {
    return this.publicRequest;
  }

  async getForInvitedDriver() {
    return this.publicRequest;
  }

  async getForRequester() {
    return this.ownerRequest;
  }

  async getJourneyState() {
    return this.journeyState;
  }

  async findCreated() {
    return null;
  }

  async create(requesterUserId: string, input: RideRequestCreateRecord) {
    this.createCalls += 1;
    this.createdRequesterUserId = requesterUserId;
    this.lastCreateInput = input;
    return { ...ownerRequest(), requesterUserId };
  }

  async update(_rideRequestId: string, _requesterUserId: string, input: RideRequestUpdateRecord) {
    this.updateCalls += 1;
    this.lastUpdateInput = input;
    return this.ownerRequest;
  }

  async updateStatus(_rideRequestId: string, _requesterUserId: string, status: RideRequestStatus) {
    return this.ownerRequest ? { ...this.ownerRequest, status } : null;
  }
}

class FakeRideParticipationRepository implements RideParticipationRepository {
  public requestResult: RideParticipation | null = participation("REQUESTED");
  public updateResult: RideParticipation | null = participation("ACCEPTED");
  public passengerResult: RideParticipation | null = participation("ACCEPTED");
  public requestError: Error | null = null;
  public lastPassengerLookup: {
    readonly rideOfferId: string;
    readonly passengerUserId: string;
  } | null = null;
  public lastStatusInput: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly actorUserId: string;
    readonly status: RideParticipationStatus;
  } | null = null;

  async listForPassenger() {
    return { items: [], nextCursor: null };
  }

  async getForPassenger(rideOfferId: string, passengerUserId: string) {
    this.lastPassengerLookup = { rideOfferId, passengerUserId };
    return this.passengerResult;
  }

  async requestParticipation() {
    if (this.requestError) throw this.requestError;
    return this.requestResult;
  }

  async updateParticipationStatus(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly actorUserId: string;
    readonly status: RideParticipationStatus;
  }) {
    this.lastStatusInput = input;
    return this.updateResult ? { ...this.updateResult, status: input.status } : null;
  }
}

class FakeRideMeetingPointRepository implements RideMeetingPointRepository {
  public upsertResult: RideMeetingPoint | null = meetingPoint();
  public authorizedResult: RideMeetingPoint | null = meetingPoint();
  public coordinationAllowed = true;
  public lastCoordinationInput: { participationId: string; viewerUserId: string } | null = null;
  public lastUpsertInput: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly driverUserId: string;
    readonly meetingPoint: RideMeetingPointInput;
  } | null = null;

  async upsertForParticipation(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly driverUserId: string;
    readonly meetingPoint: RideMeetingPointInput;
  }) {
    this.lastUpsertInput = input;
    return this.upsertResult ? { ...this.upsertResult, ...input.meetingPoint } : null;
  }

  async getForAuthorizedViewer() {
    return this.authorizedResult;
  }

  async canUseParticipationCoordination(input: {
    readonly participationId: string;
    readonly viewerUserId: string;
  }) {
    this.lastCoordinationInput = input;
    return this.coordinationAllowed;
  }
}

class FakeRideCommunityMembershipReader implements RideCommunityMembershipReader {
  public communities: RideCommunitySummary[] = [];
  public activeCommunityIds = new Set<string>();

  async listActiveMembershipCommunities() {
    return this.communities;
  }

  async isActiveMemberOfCommunity(_userId: string, communityId: string) {
    return this.activeCommunityIds.has(communityId);
  }
}

class FakeUserPresentationReader implements UserPresentationReader {
  public presentations = new Map<string, UserPresentationSummary>([
    [
      "passenger-1",
      {
        userId: "passenger-1",
        displayName: "Passenger One",
        username: "passenger_1",
        photoUrl: null,
      },
    ],
  ]);
  public lastUserIds: readonly string[] = [];

  async findByUserIds(userIds: readonly string[]) {
    this.lastUserIds = userIds;
    return userIds.flatMap((userId) => {
      const presentation = this.presentations.get(userId);
      return presentation ? [presentation] : [];
    });
  }
}

class FakeRideVehiclePhotoRepository implements RideVehiclePhotoRepository {
  public replaceError: Error | null = null;
  public replaceCalls = 0;
  public preparedUploads: Array<{
    readonly photoId: string;
    readonly rideOfferId: string;
    readonly objectKey: string;
  }> = [];

  async getForOffer(): Promise<RideVehiclePhotoRecord | null> {
    return null;
  }

  async prepareUpload(photoId: string, rideOfferId: string, objectKey: string): Promise<void> {
    this.preparedUploads.push({ photoId, rideOfferId, objectKey });
  }

  async replacePreparedUploadForOwner(input: {
    readonly photoId: string;
    readonly rideOfferId: string;
    readonly photo: {
      readonly objectKey: string;
      readonly contentType: string;
      readonly sizeBytes: number;
    };
  }) {
    this.replaceCalls += 1;
    if (this.replaceError) throw this.replaceError;
    return {
      id: input.photoId,
      rideOfferId: input.rideOfferId,
      objectKey: input.photo.objectKey,
      contentType: input.photo.contentType,
      sizeBytes: input.photo.sizeBytes,
      createdAt: now,
      updatedAt: now,
    };
  }

  async deleteForOwner(): Promise<RideVehiclePhotoRecord | null> {
    return null;
  }
}

class FakeObjectStorage implements ObjectStorage {
  public putKeys: string[] = [];
  public removedKeys: string[] = [];
  public failRemove = false;
  public returnedKey: string | null = null;
  public beforePut: ((key: string) => void) | null = null;

  async put(key: string, body: Uint8Array, contentType: string): Promise<StoredObjectDescriptor> {
    this.beforePut?.(key);
    this.putKeys.push(key);
    return { key: this.returnedKey ?? key, contentType, sizeBytes: body.byteLength };
  }

  async get(key: string): Promise<StoredObject> {
    return { key, contentType: "image/png", sizeBytes: 1, body: Uint8Array.of(1) };
  }

  async remove(key: string): Promise<void> {
    if (this.failRemove) throw new Error("expected cleanup failure");
    this.removedKeys.push(key);
  }
}

class FakeRideEventReferenceReader implements RideEventReferenceReader {
  public event: RideDestinationEventReference | null = null;
  public resolvedEventIds: string[] = [];

  async resolveRideDestinationEvent(eventId: string) {
    this.resolvedEventIds.push(eventId);
    return this.event;
  }
}

class FakeRidePitchEligibilityReader implements RidePitchEligibilityReader {
  public approvedPitchPlaceIds = new Set<string>();
  public checkedPlaceIds: string[] = [];

  async filterApprovedPitchPlaceIds(placeIds: readonly string[]) {
    this.checkedPlaceIds.push(...placeIds);
    return new Set(placeIds.filter((placeId) => this.approvedPitchPlaceIds.has(placeId)));
  }
}

class FakeRidePlaceReferenceReader implements RidePlaceReferenceReader {
  public place: RideDestinationPlaceReference | null = null;
  public resolvedPlaceIds: string[] = [];

  async resolveRideDestinationPlace(placeId: string) {
    this.resolvedPlaceIds.push(placeId);
    return this.place;
  }
}

async function assertRideError(
  operation: () => Promise<unknown>,
  statusCode: number,
  code: string,
): Promise<void> {
  await assert.rejects(operation, (error) => {
    assert.ok(error instanceof RideError);
    assert.equal(rideStatus(error.code), statusCode);
    assert.equal(error.code, code);
    return true;
  });
}

function rideStatus(code: RideErrorCode): number {
  switch (code) {
    case "RIDE_PICKUP_PLACE_NOT_FOUND":
    case "RIDE_PICKUP_EVENT_NOT_FOUND":
      return 404;
    case "RIDE_PICKUP_REFERENCE_WITHOUT_COORDINATES":
    case "RIDE_MATCH_DAY_CONTEXT_REQUIRED":
    case "RIDE_MATCH_DAY_DESTINATION_NOT_ELIGIBLE":
    case "RIDE_MATCH_DAY_PICKUP_NOT_ELIGIBLE":
    case "RIDE_MATCH_DAY_PICKUP_REQUIRED":
    case "RIDE_MATCH_DAY_COORDINATES_REQUIRED":
      return 400;
    case "RIDE_MATCH_DAY_LEG_IMMUTABLE":
    case "RIDE_ENDPOINT_POLICY_IMMUTABLE":
      return 409;
    case "RIDE_JOURNEY_CONFLICT":
    case "RIDE_ENDPOINT_POLICY_CONTEXT_REQUIRED":
    case "RIDE_HOOMA_PLACE_DESTINATION_NOT_ELIGIBLE":
    case "RIDE_HOOMA_PLACE_PICKUP_NOT_ELIGIBLE":
    case "RIDE_CURRENT_LOCATION_PICKUP_REQUIRED":
      return 400;
    case "RIDE_DESTINATION_REQUIRED":
    case "RIDE_DESTINATION_STRATEGY_CONFLICT":
    case "RIDE_VEHICLE_PHOTO_REQUIRED":
      return 400;
    case "RIDE_VEHICLE_PHOTO_TOO_LARGE":
      return 413;
    case "RIDE_VEHICLE_PHOTO_TYPE_INVALID":
      return 415;
    case "RIDE_OFFER_NOT_FOUND":
    case "RIDE_REQUEST_NOT_FOUND":
    case "RIDE_PARTICIPATION_NOT_FOUND":
    case "RIDE_DESTINATION_EVENT_NOT_FOUND":
    case "RIDE_DESTINATION_PLACE_NOT_FOUND":
    case "RIDE_VEHICLE_PHOTO_NOT_FOUND":
      return 404;
    case "RIDE_PARTICIPATION_CANCEL_FORBIDDEN":
    case "RIDE_MEETING_POINT_FORBIDDEN":
    case "RIDE_PARTICIPATION_WHISTLE_FORBIDDEN":
    case "RIDE_OFFER_MANAGE_FORBIDDEN":
    case "RIDE_REQUEST_MANAGE_FORBIDDEN":
    case "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN":
    case "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN":
      return 403;
    case "RIDE_VEHICLE_PHOTO_STORAGE_NOT_CONFIGURED":
    case "RIDE_VEHICLE_PHOTO_UPLOAD_FAILED":
    case "RIDE_VEHICLE_PHOTO_UNAVAILABLE":
      return 503;
    default:
      return 409;
  }
}

function offerCreateInput(): RideOfferCreateInput {
  return {
    destination: customDestination(),
    originAreaLabel: "Lac 2",
    departureAt: now,
    totalSeats: 2,
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    waypoints: [],
  };
}

function requestCreateInput(): RideRequestCreateInput {
  return {
    destination: customDestination(),
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: now,
    passengerCount: 1,
    note: null,
    expiresAt: futureExpiry,
  };
}

function placeReference(
  overrides: Partial<RideDestinationPlaceReference> = {},
): RideDestinationPlaceReference {
  return {
    id: "place-1",
    name: "Stade X",
    address: "Ariana",
    city: "Ariana",
    houma: null,
    latitude: 36.8,
    longitude: 10.2,
    status: "APPROVED",
    ...overrides,
  };
}

function watchEvent(
  overrides: Partial<RideDestinationEventReference> = {},
): RideDestinationEventReference {
  return {
    id: "watch-1",
    title: "Derby watch",
    startsAt: new Date(now),
    status: "PUBLISHED",
    type: "WATCH",
    venue: null,
    ...overrides,
  };
}

function customDestination(): RideDestinationInput {
  return { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" };
}

function publicOffer(): PublicRideOffer {
  return {
    id: "offer-1",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Stade Olympique de Rades" },
    originAreaLabel: "Lac 2",
    departureAt: now,
    totalSeats: 2,
    availableSeats: 2,
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    hasVehiclePhoto: false,
    waypoints: [],
    createdAt: now,
    updatedAt: now,
  };
}

function ownerOffer(): RideOfferForOwnerRecord {
  return { ...publicOffer(), driverUserId: "driver-1", participations: [] };
}

function publicRequest(): PublicRideRequest {
  return {
    id: "request-1",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Stade Olympique de Rades" },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: now,
    passengerCount: 1,
    note: null,
    expiresAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

function ownerRequest(): RideRequestForOwner {
  return { ...publicRequest(), requesterUserId: "requester-1", audience: { scope: "GLOBAL" } };
}

function participation(status: RideParticipationStatus): RideParticipation {
  return {
    id: "part-1",
    rideOfferId: "offer-1",
    passengerUserId: "passenger-1",
    seatCount: 1,
    status,
    requestedAt: now,
    respondedAt: null,
    cancelledAt: null,
    completedAt: null,
  };
}

function meetingPoint(): RideMeetingPoint {
  return {
    id: "meeting-1",
    participationId: "part-1",
    label: "Gate 4",
    latitude: 36.8,
    longitude: 10.18,
    createdAt: now,
    updatedAt: now,
  };
}

test("Ride services logs bounded provider diagnostics while returning its generic unavailable error", async () => {
  const { OpenStreetMapLocationProvider } =
    await import("../apps/api/src/modules/geolocation/infrastructure/openstreetmap-location.provider.js");
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA Ride (https://hooma.example.test)",
    redis: {
      command: async (parts) => (parts[0] === "EVAL" ? 0 : null),
    } as never,
    fetcher: async () => Response.json({ error: "private provider body" }, { status: 403 }),
  });
  const fixture = createServiceFixture(provider);
  const warnings: unknown[][] = [];
  const previousWarn = console.warn;
  console.warn = (...values) => {
    warnings.push(values);
  };
  try {
    await assert.rejects(
      fixture.locationService.searchRideLocations("Private street"),
      (error: unknown) =>
        error instanceof RideError &&
        error.code === "RIDE_LOCATION_PROVIDER_UNAVAILABLE" &&
        error.message === "Ride location search is temporarily unavailable",
    );
    await assert.rejects(
      fixture.locationService.reverseRideLocation(36, 10),
      (error: unknown) =>
        error instanceof RideError &&
        error.message === "Ride address lookup is temporarily unavailable",
    );
    assert.deepEqual(warnings, [
      [
        "Ride location provider failure",
        { provider: "openstreetmap", operation: "search", category: "http_error", status: 403 },
      ],
      [
        "Ride location provider failure",
        { provider: "openstreetmap", operation: "reverse", category: "http_error", status: 403 },
      ],
    ]);
    assert.doesNotMatch(
      JSON.stringify(warnings),
      /Private street|private provider body|36\.8|10\.18|private-key/,
    );
  } finally {
    console.warn = previousWarn;
  }
});
