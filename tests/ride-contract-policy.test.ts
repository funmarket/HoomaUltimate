import assert from "node:assert/strict";
import test from "node:test";
import {
  publicRideOfferSchema,
  publicRideRequestSchema,
  rideCompensationTermsSchema,
  rideOfferCompensationTermsSchema,
  rideContextSchema,
  rideDestinationColumnsSchema,
  rideOfferForOwnerSchema,
  rideOfferCreateSchema,
  rideRequestAudienceCommandSchema,
  rideRequestCommunityFeedSchema,
  rideRequestCompensationTermsSchema,
  rideRequestCreateSchema,
  rideRequestForOwnerSchema,
  rideMeetingPointInputSchema,
  rideMineQuerySchema,
} from "../packages/contracts/src/rides.js";
import { rideMineResponseQuerySchema } from "../packages/contracts/src/ride-request-responses.js";
import {
  RidePolicyError,
  assertDriverCanReceivePassenger,
  assertRideCompensationTerms,
  assertSingleRideDestinationStrategy,
  canTransitionRideOfferStatus,
  canTransitionRideParticipationStatus,
  canTransitionRideRequestStatus,
  canViewRideMeetingPoint,
  toPublicRideOffer,
} from "../apps/api/src/modules/rides/shared/domain/ride-policy.js";

const now = "2026-08-30T12:00:00.000Z";

test("Ride owner contract preserves the custom destination location for editing", () => {
  const owner = {
    ...validPublicOffer(),
    driverUserId: "driver-1",
    completedAt: null,
    endedEarlyAt: null,
    participations: [],
    customDestinationLocation: { latitude: 36.8, longitude: 10.2 },
    originLocation: { label: "North entrance", latitude: 36.8, longitude: 10.2 },
    matchDayLeg: null,
    originPlaceId: null,
    originEventId: null,
  };
  assert.deepEqual(rideOfferForOwnerSchema.parse(owner).customDestinationLocation, {
    latitude: 36.8,
    longitude: 10.2,
  });
  assert.deepEqual(rideOfferForOwnerSchema.parse(owner).originLocation, {
    label: "North entrance",
    latitude: 36.8,
    longitude: 10.2,
  });
});

test("Ride private location contracts require coordinates to be a valid pair", () => {
  const base = {
    context: "GENERAL",
    destination: { type: "CUSTOM", customDestinationLabel: "Airport" },
    originAreaLabel: "Public area",
    departureAt: now,
    totalSeats: 1,
  };
  assert.equal(
    rideOfferCreateSchema.safeParse({
      ...base,
      originLocation: { label: "Door 4", latitude: 36.8, longitude: 10.2 },
    }).success,
    true,
  );
  assert.equal(
    rideOfferCreateSchema.safeParse({
      ...base,
      originLocation: { label: "Door 4", latitude: 36.8 },
    }).success,
    false,
  );
  assert.equal(
    rideMeetingPointInputSchema.safeParse({ label: "Gate", latitude: 36.8 }).success,
    false,
  );
  assert.equal(
    rideMeetingPointInputSchema.safeParse({ label: "Gate", latitude: 36.8, longitude: 10.2 })
      .success,
    true,
  );
});

test("custom Ride destination retains a complete confirmed coordinate pair", () => {
  const parsed = rideOfferCreateSchema.parse({
    context: "GENERAL",
    destination: { type: "CUSTOM", customDestinationLabel: "Tunis", latitude: 0, longitude: 0 },
    originAreaLabel: "Menzah",
    departureAt: now,
    totalSeats: 2,
    compensationTerms: { type: "FREE" },
  });
  assert.deepEqual(parsed.destination, {
    type: "CUSTOM",
    customDestinationLabel: "Tunis",
    latitude: 0,
    longitude: 0,
  });
});

test("custom Ride destination rejects incomplete or invalid coordinate pairs", () => {
  const base = {
    context: "GENERAL",
    originAreaLabel: "Menzah",
    departureAt: now,
    totalSeats: 2,
    compensationTerms: { type: "FREE" },
  };
  for (const coordinates of [
    { latitude: 36.8 },
    { longitude: 10.2 },
    { latitude: 91, longitude: 10.2 },
    { latitude: 36.8, longitude: -181 },
    { latitude: Number.NaN, longitude: 10.2 },
  ]) {
    assert.equal(
      rideOfferCreateSchema.safeParse({
        ...base,
        destination: { type: "CUSTOM", customDestinationLabel: "Tunis", ...coordinates },
      }).success,
      false,
    );
  }
});

test("canonical Ride destinations reject custom coordinate fields", () => {
  const base = {
    context: "GENERAL",
    originAreaLabel: "Menzah",
    departureAt: now,
    totalSeats: 2,
    compensationTerms: { type: "FREE" },
  };
  assert.equal(
    rideOfferCreateSchema.safeParse({
      ...base,
      destination: { type: "PLACE", placeId: "place-1", latitude: 36.8, longitude: 10.2 },
    }).success,
    false,
  );
  assert.equal(
    rideOfferCreateSchema.safeParse({
      ...base,
      destination: { type: "EVENT", eventId: "event-1", latitude: 36.8, longitude: 10.2 },
    }).success,
    false,
  );
});

function validPublicOffer() {
  return {
    id: "ride-offer-1",
    status: "OPEN" as const,
    context: "MATCHDAY" as const,
    destination: {
      type: "EVENT" as const,
      eventId: "event-1",
      title: "Derby night",
      startsAt: now,
    },
    originAreaLabel: "La Marsa",
    departureAt: now,
    totalSeats: 3,
    availableSeats: 2,
    termsVersion: 1,
    compensationTerms: { type: "FREE" as const },
    vehicleMake: "Peugeot",
    vehicleModel: "208",
    vehicleColor: "Black",
    vehicleYear: null,
    note: null,
    hasVehiclePhoto: false,
    waypoints: [],
    createdAt: now,
    updatedAt: now,
  };
}

function validPublicRequest() {
  return {
    id: "ride-request-1",
    context: "GENERAL" as const,
    status: "OPEN" as const,
    destination: { type: "CUSTOM" as const, label: "Airport" },
    pickupAreaLabel: "La Marsa",
    desiredDepartureAt: now,
    passengerCount: 1,
    compensationTerms: { type: "FREE" as const },
    note: null,
    expiresAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

test("Ride offer create contract accepts exactly one destination strategy", () => {
  assert.equal(
    rideOfferCreateSchema.safeParse({
      context: "MATCHDAY",
      destination: { type: "EVENT", eventId: "event-1" },
      originAreaLabel: "Menzah",
      departureAt: now,
      totalSeats: 2,
      compensationTerms: { type: "FREE" },
    }).success,
    true,
  );

  assert.equal(
    rideOfferCreateSchema.safeParse({
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: "Stadium Gate 4" },
      originAreaLabel: "Menzah",
      departureAt: now,
      totalSeats: 2,
      compensationTerms: { type: "FREE" },
    }).success,
    true,
  );

  assert.equal(
    rideDestinationColumnsSchema.safeParse({
      eventId: "event-1",
      destinationPlaceId: "place-1",
      customDestinationLabel: null,
    }).success,
    false,
  );
});

test("Ride context contract accepts Matchday and General without splitting Ride", () => {
  assert.equal(rideContextSchema.safeParse("MATCHDAY").success, true);
  assert.equal(rideContextSchema.safeParse("GENERAL").success, true);
  assert.equal(rideContextSchema.safeParse("ANYWHERE").success, false);
  assert.equal(rideContextSchema.safeParse("MATCHDAY_RIDE").success, false);
});

test("Ride offer contract requires advertised FREE or CASH compensation terms", () => {
  assert.equal(
    rideOfferCreateSchema.safeParse({
      context: "GENERAL",
      destination: { type: "PLACE", placeId: "place-1" },
      originAreaLabel: "La Marsa",
      departureAt: now,
      totalSeats: 3,
      compensationTerms: { type: "FREE" },
    }).success,
    true,
  );

  assert.equal(
    rideOfferCreateSchema.safeParse({
      context: "MATCHDAY",
      destination: { type: "EVENT", eventId: "event-1" },
      originAreaLabel: "Menzah",
      departureAt: now,
      totalSeats: 2,
      compensationTerms: {
        type: "CASH",
        amountMinor: 10000,
        currency: "TND",
        basis: "PER_SEAT",
      },
    }).success,
    true,
  );

  assert.equal(
    rideOfferCreateSchema.safeParse({
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: "Airport" },
      originAreaLabel: "Marsa",
      departureAt: now,
      totalSeats: 1,
      compensationTerms: {
        type: "CASH",
        amountMinor: 10000,
        currency: "TND",
      },
    }).success,
    false,
  );

  assert.equal(
    rideOfferCreateSchema.safeParse({
      context: "MATCHDAY",
      destination: { type: "EVENT", eventId: "event-1" },
      originAreaLabel: "Menzah",
      departureAt: now,
      totalSeats: 2,
      compensationTerms: {
        type: "CASH",
        amountMinor: 10000,
        currency: "TND",
        basis: "PER_SEAT",
        paymentIntentId: "pi_1",
      },
    }).success,
    false,
  );
});

test("Ride offer compensation contract accepts only supported cash currencies", () => {
  for (const currency of ["TND", "EUR", "USD"] as const) {
    assert.equal(
      rideOfferCompensationTermsSchema.safeParse({
        type: "CASH",
        amountMinor: 1000,
        currency,
        basis: "PER_SEAT",
      }).success,
      true,
    );
  }

  for (const currency of ["GBP", "JPY", "XYZ"] as const) {
    assert.equal(
      rideOfferCompensationTermsSchema.safeParse({
        type: "CASH",
        amountMinor: 1000,
        currency,
        basis: "TOTAL",
      }).success,
      false,
    );
  }
});

test("Ride request compensation contract accepts only supported cash currencies", () => {
  for (const currency of ["TND", "EUR", "USD"] as const) {
    assert.equal(
      rideRequestCompensationTermsSchema.safeParse({
        type: "CASH",
        amountMinor: 1000,
        currency,
      }).success,
      true,
    );
  }

  for (const currency of ["GBP", "JPY", "XYZ"] as const) {
    assert.equal(
      rideRequestCompensationTermsSchema.safeParse({
        type: "CASH",
        amountMinor: 1000,
        currency,
      }).success,
      false,
    );
  }
});

test("Ride request contract supports no cash offer or advertised cash offer only", () => {
  assert.equal(
    rideRequestCreateSchema.safeParse({
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: "Airport" },
      pickupAreaLabel: "La Marsa",
      desiredDepartureAt: now,
      passengerCount: 1,
      expiresAt: now,
      compensationTerms: { type: "FREE" },
      audience: { scope: "GLOBAL" },
    }).success,
    true,
  );

  assert.equal(
    rideRequestCreateSchema.safeParse({
      context: "MATCHDAY",
      destination: { type: "EVENT", eventId: "event-1" },
      pickupAreaLabel: "Menzah",
      desiredDepartureAt: now,
      passengerCount: 2,
      expiresAt: now,
      compensationTerms: { type: "CASH", amountMinor: 8000, currency: "TND" },
      audience: { scope: "GLOBAL" },
    }).success,
    true,
  );

  assert.equal(
    rideCompensationTermsSchema.safeParse({
      type: "PAYMENT_INTENT",
      amountMinor: 8000,
      currency: "TND",
    }).success,
    false,
  );

  assert.equal(
    rideRequestCreateSchema.safeParse({
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: "Airport" },
      pickupAreaLabel: "Menzah",
      desiredDepartureAt: now,
      passengerCount: 2,
      expiresAt: now,
      compensationTerms: {
        type: "CASH",
        amountMinor: 8000,
        currency: "TND",
        paymentIntentId: "pi_1",
      },
    }).success,
    false,
  );
});

test("Ride request audience contract accepts explicit global one-HOOMA and server-resolved all-current commands", () => {
  assert.equal(rideRequestAudienceCommandSchema.safeParse({ scope: "GLOBAL" }).success, true);
  assert.equal(
    rideRequestAudienceCommandSchema.safeParse({
      scope: "COMMUNITY",
      selection: "ONE",
      communityId: "community-a",
    }).success,
    true,
  );
  assert.equal(
    rideRequestAudienceCommandSchema.safeParse({ scope: "COMMUNITY", selection: "ALL_CURRENT" })
      .success,
    true,
  );
});

test("Ride request audience contract rejects impossible command combinations", () => {
  assert.equal(
    rideRequestAudienceCommandSchema.safeParse({ scope: "GLOBAL", communityId: "community-a" })
      .success,
    false,
  );
  assert.equal(
    rideRequestAudienceCommandSchema.safeParse({
      scope: "COMMUNITY",
      selection: "ONE",
      communityId: "",
    }).success,
    false,
  );
  assert.equal(
    rideRequestAudienceCommandSchema.safeParse({
      scope: "COMMUNITY",
      selection: "ALL_CURRENT",
      communityIds: ["community-a"],
    }).success,
    false,
  );
  assert.equal(
    rideRequestAudienceCommandSchema.safeParse({ scope: "COMMUNITY", selection: "EVERYONE" })
      .success,
    false,
  );
  assert.equal(rideRequestAudienceCommandSchema.safeParse({ scope: "PUBLIC" }).success, false);
});

test("Ride request owner and Community feed contracts expose truthful audience projections", () => {
  const ownerRequest = {
    ...validPublicRequest(),
    requesterUserId: "requester-1",
    matchDayLeg: null,
    endpointPolicy: null,
    pickupPlaceId: null,
    pickupEventId: null,
    audience: {
      scope: "COMMUNITY" as const,
      communities: [{ id: "community-a", name: "La Marsa HOOMA", slug: "la-marsa" }],
    },
  };
  assert.equal(rideRequestForOwnerSchema.safeParse(ownerRequest).success, true);

  const communityFeed = {
    items: [
      {
        ...validPublicRequest(),
        href: "/rides/requests/request-1/manage",
      },
    ],
    nextCursor: null,
  };
  assert.equal(rideRequestCommunityFeedSchema.safeParse(communityFeed).success, true);
});

test("Ride public projections exclude payment processing state", () => {
  const publicOffer = validPublicOffer();
  assert.equal(publicRideOfferSchema.safeParse(publicOffer).success, true);
  assert.equal("paymentIntentId" in publicOffer, false);
  assert.equal("paidStatus" in publicOffer, false);

  const publicRequest = {
    id: "ride-request-1",
    context: "GENERAL" as const,
    status: "OPEN" as const,
    destination: { type: "CUSTOM" as const, label: "Airport" },
    pickupAreaLabel: "La Marsa",
    desiredDepartureAt: now,
    passengerCount: 1,
    compensationTerms: { type: "FREE" as const },
    note: null,
    expiresAt: now,
    createdAt: now,
    updatedAt: now,
  };
  assert.equal(publicRideRequestSchema.safeParse(publicRequest).success, true);
  assert.equal("paymentIntentId" in publicRequest, false);
  assert.equal("paidStatus" in publicRequest, false);
});

test("Ride compensation policy rejects processing and malformed cash terms", () => {
  assert.doesNotThrow(() => assertRideCompensationTerms({ type: "FREE" }));
  assert.doesNotThrow(() =>
    assertRideCompensationTerms({ type: "CASH", amountMinor: 10000, currency: "TND" }),
  );
  assert.throws(
    () => assertRideCompensationTerms({ type: "CASH", amountMinor: 0, currency: "TND" }),
    (error: unknown) =>
      error instanceof RidePolicyError && error.code === "RIDE_COMPENSATION_INVALID",
  );
  assert.throws(
    () =>
      assertRideCompensationTerms({
        type: "CASH",
        amountMinor: 10000,
        currency: "TND",
        paymentIntentId: "pi_1",
      }),
    (error: unknown) =>
      error instanceof RidePolicyError && error.code === "RIDE_COMPENSATION_PAYMENT_FORBIDDEN",
  );
});

test("Ride domain policy rejects missing or conflicting destination columns", () => {
  assert.throws(
    () =>
      assertSingleRideDestinationStrategy({
        eventId: null,
        destinationPlaceId: null,
        customDestinationLabel: null,
      }),
    (error: unknown) =>
      error instanceof RidePolicyError && error.code === "RIDE_DESTINATION_REQUIRED",
  );

  assert.throws(
    () =>
      assertSingleRideDestinationStrategy({
        eventId: "event-1",
        destinationPlaceId: "place-1",
        customDestinationLabel: null,
      }),
    (error: unknown) =>
      error instanceof RidePolicyError && error.code === "RIDE_DESTINATION_STRATEGY_CONFLICT",
  );
});

test("Ride policy forbids driver self-participation", () => {
  assert.doesNotThrow(() => assertDriverCanReceivePassenger("driver-1", "passenger-1"));
  assert.throws(
    () => assertDriverCanReceivePassenger("driver-1", "driver-1"),
    (error: unknown) =>
      error instanceof RidePolicyError && error.code === "RIDE_DRIVER_CANNOT_PARTICIPATE",
  );
});

test("Ride lifecycle policy keeps terminal states closed", () => {
  assert.equal(canTransitionRideOfferStatus("OPEN", "FULL"), true);
  assert.equal(canTransitionRideOfferStatus("OPEN", "EXPIRED"), true);
  assert.equal(canTransitionRideOfferStatus("EXPIRED", "OPEN"), false);
  assert.equal(canTransitionRideOfferStatus("CANCELLED", "OPEN"), false);
  assert.equal(canTransitionRideOfferStatus("FULL", "EXPIRED"), true);
  assert.equal(canTransitionRideOfferStatus("DEPARTED", "EXPIRED"), false);
  assert.equal(canTransitionRideRequestStatus("OPEN", "MATCHED"), true);
  assert.equal(canTransitionRideRequestStatus("MATCHED", "COMPLETED"), true);
  assert.equal(canTransitionRideRequestStatus("MATCHED", "OPEN"), false);
  assert.equal(canTransitionRideParticipationStatus("REQUESTED", "ACCEPTED"), true);
  assert.equal(canTransitionRideParticipationStatus("COMPLETED", "ACCEPTED"), false);
});

test("Ride public offer projection strips private owner and meeting-point data", () => {
  const publicOffer = toPublicRideOffer({
    ...validPublicOffer(),
    driverUserId: "driver-1",
    originLocation: { label: "Exact private driveway", latitude: 36.8, longitude: 10.2 },
    exactMeetingPoint: { label: "Private door" },
    participations: [{ passengerUserId: "passenger-1" }],
  });

  assert.equal(publicRideOfferSchema.safeParse(publicOffer).success, true);
  assert.equal("driverUserId" in publicOffer, false);
  assert.equal("exactMeetingPoint" in publicOffer, false);
  assert.equal("participations" in publicOffer, false);
  assert.equal("originLocation" in publicOffer, false);
  const publicRequest = publicRideRequestSchema.parse({
    ...validPublicRequest(),
    pickupLocation: { label: "Exact home", latitude: 36.8, longitude: 10.2 },
  });
  assert.equal("pickupLocation" in publicRequest, false);
});

test("Ride meeting point visibility is limited to driver and accepted passenger", () => {
  assert.equal(
    canViewRideMeetingPoint({
      viewerUserId: "driver-1",
      driverUserId: "driver-1",
      acceptedPassengerUserId: "passenger-1",
    }),
    true,
  );
  assert.equal(
    canViewRideMeetingPoint({
      viewerUserId: "passenger-1",
      driverUserId: "driver-1",
      acceptedPassengerUserId: "passenger-1",
    }),
    true,
  );
  assert.equal(
    canViewRideMeetingPoint({
      viewerUserId: "other-passenger",
      driverUserId: "driver-1",
      acceptedPassengerUserId: "passenger-1",
    }),
    false,
  );
  assert.equal(
    canViewRideMeetingPoint({
      viewerUserId: null,
      driverUserId: "driver-1",
      acceptedPassengerUserId: "passenger-1",
    }),
    false,
  );
});

test("My Rides reads accept only the existing active selection filter", () => {
  for (const schema of [rideMineQuerySchema, rideMineResponseQuerySchema]) {
    assert.equal(schema.parse({}).selection, undefined);
    assert.equal(schema.parse({ selection: "active" }).selection, "active");
    assert.equal(schema.safeParse({ selection: "all" }).success, false);
    assert.equal(schema.safeParse({ selection: ["active"] }).success, false);
  }
});
