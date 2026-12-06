import { z } from "zod";
import { locationSearchInputSchema } from "./geolocation.js";
import { cashCurrencySchema } from "./money.js";

const idSchema = z.string().trim().min(1);
const areaLabelSchema = z.string().trim().min(1).max(160);
const noteSchema = z.string().trim().max(1200).optional().nullable();
const vehicleFieldSchema = z.string().trim().max(80).optional().nullable();
const privateLocationSchema = z
  .object({
    label: z.string().trim().min(1).max(240),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict();

export const ridePrivateLocationInputSchema = privateLocationSchema;

/**
 * A pickup or origin supplied as a canonical reference. The server resolves it to the
 * private coordinate fields and stores only the reference for provenance.
 */
export const ridePickupReferenceInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("PLACE"), placeId: z.string().trim().min(1) }).strict(),
  z.object({ type: z.literal("EVENT"), eventId: z.string().trim().min(1) }).strict(),
]);

export const ridePickupInputSchema = z.union([
  ridePrivateLocationInputSchema,
  ridePickupReferenceInputSchema,
]);
export const ridePrivateLocationSchema = privateLocationSchema;
export const rideLocationSearchResultSchema = privateLocationSchema;
export const rideLocationSearchInputSchema = locationSearchInputSchema;
export const rideLocationReverseInputSchema = z
  .object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict();

export const RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC = "ride.vehicle-photo.delete-object";

export const rideVehiclePhotoCleanupPayloadSchema = z.union([
  z
    .object({
      rideOfferId: idSchema,
      photoId: idSchema,
      objectKey: z.string().trim().min(1),
    })
    .strict(),
  z
    .object({
      objectKey: z.string().trim().min(1),
      reason: z.enum(["REPLACED", "DELETED", "ORPHANED_AFTER_METADATA_FAILURE"]),
    })
    .strict(),
]);

export const rideContextSchema = z.enum(["MATCHDAY", "GENERAL"]);

/** Match Day journey direction. Set at creation only; it is immutable afterwards. */
export const rideMatchDayLegSchema = z.enum(["TO_GAME", "OFF_GAME"]);

/**
 * The endpoint restrictions matchDayLeg does not express. Set at creation only and immutable.
 * HOOMA_PLACE_DESTINATION: a Ride To HOOMA Places destination. HOOMA_PLACE_PICKUP: a Pick Up From
 * HOOMA Places pickup. CURRENT_LOCATION_PICKUP: a private device pickup (Pick Me Up).
 * Rules are enforced by the Ride service (ride-journey rules), not by this shape.
 */
export const rideEndpointPolicySchema = z.enum([
  "HOOMA_PLACE_DESTINATION",
  "HOOMA_PLACE_PICKUP",
  "CURRENT_LOCATION_PICKUP",
]);

export const rideCompensationBasisSchema = z.enum(["PER_SEAT", "TOTAL"]);

const rideFreeCompensationTermsSchema = z
  .object({
    type: z.literal("FREE"),
  })
  .strict();

const rideCashCompensationTermsBaseSchema = z
  .object({
    type: z.literal("CASH"),
    amountMinor: z.number().int().positive(),
    currency: cashCurrencySchema,
  })
  .strict();

export const rideOfferCompensationTermsSchema = z.discriminatedUnion("type", [
  rideFreeCompensationTermsSchema,
  rideCashCompensationTermsBaseSchema.extend({
    basis: rideCompensationBasisSchema,
  }),
]);

export const rideRequestCompensationTermsSchema = z.discriminatedUnion("type", [
  rideFreeCompensationTermsSchema,
  rideCashCompensationTermsBaseSchema,
]);

export const rideCompensationTermsSchema = z.union([
  rideOfferCompensationTermsSchema,
  rideRequestCompensationTermsSchema,
]);

export const rideOfferStatusSchema = z.enum([
  "OPEN",
  "FULL",
  "DEPARTED",
  "CANCELLED",
  "EXPIRED",
  "COMPLETED",
]);

export const rideRequestStatusSchema = z.enum([
  "OPEN",
  "MATCHED",
  "CANCELLED",
  "EXPIRED",
  "COMPLETED",
]);

export const rideParticipationStatusSchema = z.enum([
  "REQUESTED",
  "ACCEPTED",
  "REJECTED",
  "CANCELLED",
  "COMPLETED",
]);

export const rideDestinationSchema = z
  .discriminatedUnion("type", [
    z
      .object({
        type: z.literal("EVENT"),
        eventId: idSchema,
      })
      .strict(),
    z
      .object({
        type: z.literal("PLACE"),
        placeId: idSchema,
      })
      .strict(),
    z.object({
      type: z.literal("CUSTOM"),
      customDestinationLabel: areaLabelSchema,
      latitude: z.number().finite().min(-90).max(90).optional().nullable(),
      longitude: z.number().finite().min(-180).max(180).optional().nullable(),
    }),
  ])
  .superRefine((destination, context) => {
    if (destination.type !== "CUSTOM") return;
    if ((destination.latitude == null) !== (destination.longitude == null)) {
      context.addIssue({
        code: "custom",
        message: "Both destination coordinates are required together",
      });
    }
  });

export const rideDestinationColumnsSchema = z
  .object({
    eventId: idSchema.optional().nullable(),
    destinationPlaceId: idSchema.optional().nullable(),
    customDestinationLabel: areaLabelSchema.optional().nullable(),
  })
  .superRefine((input, context) => {
    const strategyCount = [
      input.eventId,
      input.destinationPlaceId,
      input.customDestinationLabel,
    ].filter((value) => value !== undefined && value !== null).length;
    if (strategyCount !== 1) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Ride destination must use exactly one Event, Place, or custom destination",
      });
    }
  });

export const rideWaypointInputSchema = z.object({
  sequence: z.number().int().min(0).max(100),
  placeId: idSchema.optional().nullable(),
  areaLabel: areaLabelSchema,
});

export const rideOfferCreateSchema = z.object({
  context: rideContextSchema.default("MATCHDAY"),
  destination: rideDestinationSchema,
  originAreaLabel: areaLabelSchema,
  originLocation: ridePickupInputSchema.nullable().optional(),
  matchDayLeg: rideMatchDayLegSchema.optional(),
  departureAt: z.string().datetime(),
  totalSeats: z.number().int().positive(),
  compensationTerms: rideOfferCompensationTermsSchema.default({ type: "FREE" }),
  vehicleMake: vehicleFieldSchema,
  vehicleModel: vehicleFieldSchema,
  vehicleColor: vehicleFieldSchema,
  note: noteSchema,
  waypoints: z.array(rideWaypointInputSchema).max(20).optional().default([]),
});

// A journey leg is established at creation. Any update that sets, changes or removes it is rejected.
// Create defaults (context, compensation) are not inherited: a partial edit must not rewrite stored values.
export const rideOfferUpdateSchema = rideOfferCreateSchema
  .omit({ matchDayLeg: true, context: true, compensationTerms: true, waypoints: true })
  .extend({
    context: rideContextSchema.optional(),
    compensationTerms: rideOfferCompensationTermsSchema.optional(),
    waypoints: z.array(rideWaypointInputSchema).max(20).optional(),
    matchDayLeg: z.never().optional(),
  })
  .partial();

export const rideRequestAudienceScopeSchema = z.enum(["GLOBAL", "COMMUNITY", "ATHLETES_COMMUNITY"]);

// HOOMA (Community) and Athletes targets are separate typed commands; an Athletes id is never a HOOMA id.
export const rideRequestAudienceCommandSchema = z.union([
  z
    .object({
      scope: z.literal("GLOBAL"),
    })
    .strict(),
  z.discriminatedUnion("selection", [
    z
      .object({
        scope: z.literal("COMMUNITY"),
        selection: z.literal("ONE"),
        communityId: idSchema,
      })
      .strict(),
    z
      .object({
        scope: z.literal("COMMUNITY"),
        selection: z.literal("ALL_CURRENT"),
      })
      .strict(),
  ]),
  z.discriminatedUnion("selection", [
    z
      .object({
        scope: z.literal("ATHLETES_COMMUNITY"),
        selection: z.literal("ONE"),
        athletesCommunityId: idSchema,
      })
      .strict(),
    z
      .object({
        scope: z.literal("ATHLETES_COMMUNITY"),
        selection: z.literal("ALL_CURRENT"),
      })
      .strict(),
  ]),
]);

export const rideRequestCreateSchema = z.object({
  context: rideContextSchema.default("MATCHDAY"),
  destination: rideDestinationSchema,
  pickupAreaLabel: areaLabelSchema,
  pickupLocation: ridePickupInputSchema.nullable().optional(),
  matchDayLeg: rideMatchDayLegSchema.optional(),
  endpointPolicy: rideEndpointPolicySchema.optional(),
  desiredDepartureAt: z.string().datetime(),
  passengerCount: z.number().int().positive(),
  compensationTerms: rideRequestCompensationTermsSchema.default({ type: "FREE" }),
  note: noteSchema,
  expiresAt: z.string().datetime(),
  audience: rideRequestAudienceCommandSchema.default({ scope: "GLOBAL" }),
});

// Journey identity (matchDayLeg, endpointPolicy) is established at creation. Any update that sets, changes or removes it is rejected.
// Create defaults (context, compensation, audience) are not inherited: a partial edit must not rewrite stored values.
export const rideRequestUpdateSchema = rideRequestCreateSchema
  .omit({
    matchDayLeg: true,
    endpointPolicy: true,
    context: true,
    compensationTerms: true,
    audience: true,
  })
  .extend({
    context: rideContextSchema.optional(),
    compensationTerms: rideRequestCompensationTermsSchema.optional(),
    audience: rideRequestAudienceCommandSchema.optional(),
    matchDayLeg: z.never().optional(),
    endpointPolicy: z.never().optional(),
  })
  .partial();

export const rideParticipationRequestSchema = z.object({
  seatCount: z.number().int().positive(),
});

export const rideMeetingPointInputSchema = z
  .object({
    label: z.string().trim().min(1).max(240),
    latitude: z.number().finite().min(-90).max(90).optional().nullable(),
    longitude: z.number().finite().min(-180).max(180).optional().nullable(),
  })
  .superRefine((value, context) => {
    if ((value.latitude == null) !== (value.longitude == null)) {
      context.addIssue({
        code: "custom",
        message: "Latitude and longitude must be supplied together",
      });
    }
  });

export const rideDestinationSummarySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("EVENT"),
    eventId: idSchema,
    title: z.string().min(1),
    startsAt: z.string().datetime(),
  }),
  z.object({
    type: z.literal("PLACE"),
    placeId: idSchema,
    name: z.string().min(1),
    city: z.string().nullable(),
    houma: z.string().nullable(),
  }),
  z.object({
    type: z.literal("CUSTOM"),
    label: z.string().min(1),
  }),
]);

export const rideWaypointSchema = z.object({
  id: idSchema,
  sequence: z.number().int().min(0),
  placeId: idSchema.nullable(),
  areaLabel: z.string().min(1),
});

export const publicRideMapLocationSchema = z.object({
  label: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const publicRideOfferSchema = z.object({
  id: idSchema,
  context: rideContextSchema,
  status: rideOfferStatusSchema,
  destination: rideDestinationSummarySchema,
  originAreaLabel: z.string().min(1),
  departureAt: z.string().datetime(),
  totalSeats: z.number().int().positive(),
  availableSeats: z.number().int().min(0),
  compensationTerms: rideOfferCompensationTermsSchema,
  vehicleMake: z.string().nullable(),
  vehicleModel: z.string().nullable(),
  vehicleColor: z.string().nullable(),
  note: z.string().nullable(),
  hasVehiclePhoto: z.boolean(),
  waypoints: z.array(rideWaypointSchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const rideParticipationSchema = z.object({
  id: idSchema,
  rideOfferId: idSchema,
  passengerUserId: idSchema,
  seatCount: z.number().int().positive(),
  status: rideParticipationStatusSchema,
  requestedAt: z.string().datetime(),
  respondedAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
});

export const ridePassengerPresentationSchema = z.object({
  displayName: z.string().min(1),
  username: z.string().min(1),
  photoUrl: z.string().nullable(),
});

export const rideParticipationForDriverSchema = rideParticipationSchema.extend({
  passenger: ridePassengerPresentationSchema.nullable(),
});

export const rideMeetingPointSchema = z.object({
  id: idSchema,
  participationId: idSchema,
  label: z.string().min(1),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const rideOfferForOwnerSchema = publicRideOfferSchema.extend({
  driverUserId: idSchema,
  participations: z.array(rideParticipationForDriverSchema),
  customDestinationLocation: publicRideMapLocationSchema
    .pick({ latitude: true, longitude: true })
    .nullable()
    .optional(),
  originLocation: ridePrivateLocationSchema.nullable().optional(),
  matchDayLeg: rideMatchDayLegSchema.nullable(),
  originPlaceId: idSchema.nullable(),
  originEventId: idSchema.nullable(),
});

export const publicRideRequestSchema = z.object({
  id: idSchema,
  context: rideContextSchema,
  status: rideRequestStatusSchema,
  destination: rideDestinationSummarySchema,
  pickupAreaLabel: z.string().min(1),
  desiredDepartureAt: z.string().datetime(),
  passengerCount: z.number().int().positive(),
  compensationTerms: rideRequestCompensationTermsSchema,
  note: z.string().nullable(),
  expiresAt: z.string().datetime(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const rideRequestAudienceCommunitySchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  slug: z.string().min(1),
});

export const rideRequestOwnerAudienceSchema = z.discriminatedUnion("scope", [
  z.object({ scope: z.literal("GLOBAL") }).strict(),
  z
    .object({
      scope: z.literal("COMMUNITY"),
      communities: z.array(rideRequestAudienceCommunitySchema),
    })
    .strict(),
  z
    .object({
      scope: z.literal("ATHLETES_COMMUNITY"),
      athletesCommunities: z.array(rideRequestAudienceCommunitySchema),
    })
    .strict(),
]);

export const rideRequestForOwnerSchema = publicRideRequestSchema.extend({
  requesterUserId: idSchema,
  audience: rideRequestOwnerAudienceSchema,
  customDestinationLocation: publicRideMapLocationSchema
    .pick({ latitude: true, longitude: true })
    .nullable()
    .optional(),
  pickupLocation: ridePrivateLocationSchema.nullable().optional(),
  matchDayLeg: rideMatchDayLegSchema.nullable(),
  endpointPolicy: rideEndpointPolicySchema.nullable(),
  pickupPlaceId: idSchema.nullable(),
  pickupEventId: idSchema.nullable(),
});

export const publicRideOfferListSchema = z.object({
  items: z.array(publicRideOfferSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const publicRideRequestListSchema = z.object({
  items: z.array(publicRideRequestSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const rideRequestCommunityFeedItemSchema = publicRideRequestSchema.extend({
  href: z.string().min(1),
});

export const rideRequestCommunityFeedSchema = z.object({
  items: z.array(rideRequestCommunityFeedItemSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const rideMineQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offerCursor: idSchema.optional(),
  requestCursor: idSchema.optional(),
  participationCursor: idSchema.optional(),
});

export const rideMineOfferSchema = publicRideOfferSchema.extend({
  participationCount: z.number().int().nonnegative(),
});

export const rideMineOfferListSchema = z.object({
  items: z.array(rideMineOfferSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const rideOfferForOwnerListSchema = z.object({
  items: z.array(rideOfferForOwnerSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const rideRequestForOwnerListSchema = z.object({
  items: z.array(rideRequestForOwnerSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const rideParticipationForPassengerSchema = rideParticipationSchema.extend({
  offer: publicRideOfferSchema,
});

export const rideParticipationForPassengerListSchema = z.object({
  items: z.array(rideParticipationForPassengerSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const rideMineSchema = z.object({
  offers: rideMineOfferListSchema,
  requests: rideRequestForOwnerListSchema,
  participations: rideParticipationForPassengerListSchema,
});

export type RideOfferStatus = z.infer<typeof rideOfferStatusSchema>;
export type RideRequestStatus = z.infer<typeof rideRequestStatusSchema>;
export type RideRequestAudienceScope = z.infer<typeof rideRequestAudienceScopeSchema>;
export type RideRequestAudienceCommand = z.infer<typeof rideRequestAudienceCommandSchema>;
export type RideRequestAudienceCommunity = z.infer<typeof rideRequestAudienceCommunitySchema>;
export type RideRequestOwnerAudience = z.infer<typeof rideRequestOwnerAudienceSchema>;
export type RideParticipationStatus = z.infer<typeof rideParticipationStatusSchema>;
export type RideContext = z.infer<typeof rideContextSchema>;
export type RideCompensationBasis = z.infer<typeof rideCompensationBasisSchema>;
export type RideOfferCompensationTerms = z.infer<typeof rideOfferCompensationTermsSchema>;
export type RideRequestCompensationTerms = z.infer<typeof rideRequestCompensationTermsSchema>;
export type RideCompensationTerms = z.infer<typeof rideCompensationTermsSchema>;
export type RideDestinationInput = z.infer<typeof rideDestinationSchema>;
export type RideDestinationColumns = z.infer<typeof rideDestinationColumnsSchema>;
export type RideWaypointInput = z.infer<typeof rideWaypointInputSchema>;
export type RideOfferCreateInput = z.input<typeof rideOfferCreateSchema>;
export type RideOfferUpdateInput = z.input<typeof rideOfferUpdateSchema>;
export type RideRequestCreateInput = z.input<typeof rideRequestCreateSchema>;
export type RideRequestUpdateInput = z.input<typeof rideRequestUpdateSchema>;
export type RideParticipationRequestInput = z.infer<typeof rideParticipationRequestSchema>;
export type RideMeetingPointInput = z.infer<typeof rideMeetingPointInputSchema>;
export type RidePrivateLocation = z.infer<typeof ridePrivateLocationSchema>;
export type RidePickupInput = z.input<typeof ridePickupInputSchema>;
export type RideMatchDayLeg = z.infer<typeof rideMatchDayLegSchema>;
export type RideEndpointPolicy = z.infer<typeof rideEndpointPolicySchema>;
export type RideLocationSearchResult = z.infer<typeof rideLocationSearchResultSchema>;
export type RideDestinationSummary = z.infer<typeof rideDestinationSummarySchema>;
export type RideWaypoint = z.infer<typeof rideWaypointSchema>;
export type PublicRideMapLocation = z.infer<typeof publicRideMapLocationSchema>;
export type PublicRideOffer = z.infer<typeof publicRideOfferSchema>;
export type RideParticipation = z.infer<typeof rideParticipationSchema>;
export type RidePassengerPresentation = z.infer<typeof ridePassengerPresentationSchema>;
export type RideParticipationForDriver = z.infer<typeof rideParticipationForDriverSchema>;
export type RideMeetingPoint = z.infer<typeof rideMeetingPointSchema>;
export type RideOfferForOwner = z.infer<typeof rideOfferForOwnerSchema>;
export type PublicRideRequest = z.infer<typeof publicRideRequestSchema>;
export type RideRequestForOwner = z.infer<typeof rideRequestForOwnerSchema>;
export type PublicRideOfferList = z.infer<typeof publicRideOfferListSchema>;
export type PublicRideRequestList = z.infer<typeof publicRideRequestListSchema>;
export type RideRequestCommunityFeedItem = z.infer<typeof rideRequestCommunityFeedItemSchema>;
export type RideRequestCommunityFeed = z.infer<typeof rideRequestCommunityFeedSchema>;
export type RideMineQuery = z.input<typeof rideMineQuerySchema>;
export type RideMineListQuery = z.infer<typeof rideMineQuerySchema>;
export type RideMineOffer = z.infer<typeof rideMineOfferSchema>;
export type RideMineOfferList = z.infer<typeof rideMineOfferListSchema>;
export type RideOfferForOwnerList = z.infer<typeof rideOfferForOwnerListSchema>;
export type RideRequestForOwnerList = z.infer<typeof rideRequestForOwnerListSchema>;
export type RideParticipationForPassenger = z.infer<typeof rideParticipationForPassengerSchema>;
export type RideParticipationForPassengerList = z.infer<
  typeof rideParticipationForPassengerListSchema
>;
export type RideMine = z.infer<typeof rideMineSchema>;

/** A responder's lift reply to a Ride request. Carries no contact details or exact pickup. */
export type RideLiftResponseStatus =
  "PENDING" | "ACCEPTED" | "DECLINED" | "WITHDRAWN" | "SUPERSEDED";

export interface RideLiftResponseForResponder {
  readonly id: string;
  readonly rideRequestId: string;
  readonly status: RideLiftResponseStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly resolvedAt: string | null;
}

/** Owner view: the same reply plus the responder's public display identity. */
export interface RideLiftResponseForOwner extends RideLiftResponseForResponder {
  readonly responder: {
    readonly userId: string;
    readonly displayName: string;
    readonly username: string;
    readonly photoUrl: string | null;
  };
}

/**
 * The responder's private receipt: their own reply plus the minimal public-safe trip context.
 * It never carries exact pickup, GPS, contact details or private map URLs; the governing rule
 * keeps exact Request pickup requester-only.
 */
export interface RideLiftResponseReceipt extends RideLiftResponseForResponder {
  readonly request: {
    readonly id: string;
    readonly status: PublicRideRequest["status"];
    readonly destination: PublicRideRequest["destination"];
    readonly pickupAreaLabel: string;
    readonly desiredDepartureAt: string;
    readonly passengerCount: number;
  };
}
