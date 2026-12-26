import { z } from "zod";
import { locationSearchInputSchema, type DrivingRoute } from "./geolocation.js";
import { isGeographicCoordinates, type GeographicCoordinates } from "./geolocation/coordinates.js";
import { cashCurrencySchema } from "./money.js";
import { isIso3166Alpha2 } from "./iso-3166-alpha-2.js";
export { ISO_3166_ALPHA_2_CODES as RIDE_REGISTRATION_COUNTRY_CODES } from "./iso-3166-alpha-2.js";

const idSchema = z.string().trim().min(1);
/** Matches the stored column width. */
export const RIDE_TEAM_NAME_MAX_LENGTH = 60;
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
export const RIDE_DRIVER_REGISTRATION_SLOTS = [
  "FRONT",
  "REAR",
  "LEFT",
  "RIGHT",
  "PLATE",
  "FACE",
] as const;
export const rideDriverRegistrationSlotSchema = z.enum(RIDE_DRIVER_REGISTRATION_SLOTS);
export type RideDriverRegistrationSlot = z.infer<typeof rideDriverRegistrationSlotSchema>;

export const RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC = "ride.driver-profile-photo.reconcile";
export const rideDriverProfilePhotoCleanupPayloadSchema = z
  .object({
    userId: idSchema,
    mediaId: z.string().uuid(),
    objectKey: z.string().trim().min(1),
    slot: rideDriverRegistrationSlotSchema.optional(),
    assetKind: z.enum(["PROFILE", "REGISTRATION", "DISPLAY"]).optional(),
    variants: z
      .array(z.enum(["master", "card", "thumb"]))
      .nonempty()
      .optional(),
  })
  .strict();

const vehicleYearSchema = z
  .number()
  .int()
  .min(1886)
  .max(new Date().getUTCFullYear() + 1)
  .nullable()
  .optional();

export const rideDriverVehicleInputSchema = z
  .object({
    make: z.string().trim().min(1).max(80),
    model: z.string().trim().min(1).max(80),
    year: vehicleYearSchema,
    color: z.string().trim().min(1).max(40).nullable().optional(),
  })
  .strict();

export const RIDE_DRIVER_SAFETY_VERSION = "driver-safety-v1";
/** The current sharing policy: the Driver Card is shown on the driver's own Passport. */
export const RIDE_DRIVER_DISPLAY_POLICY_VERSION = "driver-display-v3";
/** Policies under which an accepted passenger sees the card. v2 covered passengers only, never a public page. */
export const RIDE_DRIVER_PASSENGER_POLICY_VERSIONS: readonly string[] = [
  "driver-display-v2",
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
];

export const RIDE_DRIVER_DISPLAY_SLOTS = ["FRONT", "REAR", "LEFT", "RIGHT", "FACE"] as const;
export const rideDriverDisplaySlotSchema = z.enum(RIDE_DRIVER_DISPLAY_SLOTS);
export type RideDriverDisplaySlot = z.infer<typeof rideDriverDisplaySlotSchema>;

export const rideDriverDisplayPolicyConsentSchema = z
  .object({ version: z.literal(RIDE_DRIVER_DISPLAY_POLICY_VERSION) })
  .strict();

/**
 * A driver's number in international form. Eight digits alone is a Tunisian number; any other country
 * needs its code, written with + or 00.
 */
export const rideContactPhoneSchema = z
  .string()
  .max(32)
  .transform((value) => {
    const compact = value.replace(/[\s.()-]/g, "").replace(/^00/, "+");
    return /^\d{8}$/.test(compact) ? `+216${compact}` : compact;
  })
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "Enter a phone number with its country code"));

export const rideDriverRegistrationDraftSchema = rideDriverVehicleInputSchema.extend({
  registrationCountry: z
    .string()
    .trim()
    .toUpperCase()
    .refine(isIso3166Alpha2, "Use an assigned country code")
    .nullable(),
  registrationPlate: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[\p{L}\p{N}\p{M} .-]+$/u, "Use letters, numbers, spaces, dots or dashes")
    .refine((value) => /[\p{L}\p{N}]/u.test(value), "Enter a registration plate")
    .nullable(),
  /** Left out, the saved number stays. */
  contactPhone: rideContactPhoneSchema.nullable().optional(),
});
export const rideDriverRegistrationCompleteSchema = rideDriverRegistrationDraftSchema.extend({
  contactPhone: rideContactPhoneSchema,
  safetyVersion: z.literal(RIDE_DRIVER_SAFETY_VERSION),
});
export type RideDriverRegistrationDraft = z.infer<typeof rideDriverRegistrationDraftSchema>;
export type RideDriverRegistrationComplete = z.infer<typeof rideDriverRegistrationCompleteSchema>;

export const rideDriverProfileResponseSchema = z.object({
  make: z.string().min(1).max(80),
  model: z.string().min(1).max(80),
  year: z.number().int().min(1886).max(2200).nullable(),
  color: z.string().max(40).nullable(),
  photoMediaId: z.string().uuid().nullable(),
  photoUrl: z.string().startsWith("/").nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export const rideDriverProfileMineSchema = z.object({
  profile: rideDriverProfileResponseSchema.nullable(),
  driverStatus: z.boolean(),
});
export const rideDriverRegistrationSchema = z.object({
  profile: rideDriverProfileResponseSchema.nullable(),
  registrationCountry: z.string().nullable(),
  registrationPlate: z.string().nullable(),
  contactPhone: z.string().nullable(),
  safetyVersion: z.string().nullable(),
  safetyAcceptedAt: z.string().datetime().nullable(),
  complete: z.boolean(),
  photos: z.array(
    z.object({
      slot: rideDriverRegistrationSlotSchema,
      mediaId: z.string().uuid(),
      displayApproved: z.boolean().optional(),
    }),
  ),
  displayPolicyVersion: z.string().nullable().optional(),
  displayPolicyAcceptedAt: z.string().datetime().nullable().optional(),
});
export type RideDriverRegistration = z.infer<typeof rideDriverRegistrationSchema>;

export const rideDriverCardContextSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("OFFER_PARTICIPATION"), participationId: idSchema }).strict(),
  z.object({ kind: z.literal("REQUEST_RESPONSE"), responseId: idSchema }).strict(),
]);
export type RideDriverCardContext = z.infer<typeof rideDriverCardContextSchema>;

export const rideDriverReportCategorySchema = z.enum([
  "DANGEROUS_DRIVING",
  "HARASSMENT",
  "VEHICLE_MISMATCH",
  "OTHER",
]);
export type RideDriverReportCategory = z.infer<typeof rideDriverReportCategorySchema>;

export const rideDriverReportInputSchema = z
  .object({
    category: rideDriverReportCategorySchema,
    description: z.string().trim().min(10).max(2000),
  })
  .strict();
export type RideDriverReportInput = z.infer<typeof rideDriverReportInputSchema>;

export const rideDriverCardSchema = z.object({
  driver: z.object({ displayName: z.string(), username: z.string() }),
  verifiedDriver: z.boolean(),
  registrationComplete: z.boolean().nullable(),
  displayPolicyAccepted: z.boolean(),
  vehicle: z.object({
    source: z.enum(["OFFER_SNAPSHOT", "REGISTERED", "UNAVAILABLE"]),
    make: z.string().nullable(),
    model: z.string().nullable(),
    year: z.number().int().nullable(),
    color: z.string().nullable(),
  }),
  registrationPlate: z.string().nullable(),
  displayPhotos: z.array(
    z.object({ slot: rideDriverDisplaySlotSchema, url: z.string().startsWith("/") }),
  ),
  canWhistle: z.boolean(),
  statistics: z.object({
    completedRides: z.number().int().nonnegative().nullable(),
    confirmedReturningPassengers: z.number().int().nonnegative().nullable(),
    completionRate: z.number().int().min(0).max(100).nullable(),
    safetyConfirmedRides: z.null(),
  }),
  hasReported: z.boolean(),
  canReport: z.boolean(),
});
export type RideDriverCard = z.infer<typeof rideDriverCardSchema>;

export const rideDriverReportReceiptSchema = z.object({
  status: z.enum(["SUBMITTED", "ALREADY_SUBMITTED"]),
});
export type RideDriverReportReceipt = z.infer<typeof rideDriverReportReceiptSchema>;

export const rideDriverReportAdminItemSchema = z.object({
  id: idSchema,
  category: rideDriverReportCategorySchema,
  description: z.string(),
  createdAt: z.string().datetime(),
  context: z.object({
    type: z.enum(["OFFER_PARTICIPATION", "REQUEST_RESPONSE"]),
    id: idSchema,
    rideLabel: z.string(),
  }),
  reporter: z.object({ displayName: z.string(), username: z.string() }),
  driver: z.object({ displayName: z.string(), username: z.string() }),
});
export type RideDriverReportAdminItem = z.infer<typeof rideDriverReportAdminItemSchema>;

export const rideDriverReportAdminPageSchema = z.object({
  items: z.array(rideDriverReportAdminItemSchema),
  nextCursor: z.string().nullable(),
});
export type RideDriverReportAdminPage = z.infer<typeof rideDriverReportAdminPageSchema>;

export const rideDriverDisplayReviewItemSchema = z.object({
  userId: idSchema,
  reviewRevision: z.string().regex(/^[0-9a-f]{64}$/),
  registrationPlate: z.string(),
  registrationCountry: z.string(),
  vehicle: z.object({
    make: z.string(),
    model: z.string(),
    year: z.number().int(),
    color: z.string(),
  }),
  evidence: z.array(
    z.object({
      slot: rideDriverRegistrationSlotSchema,
      approved: z.boolean(),
    }),
  ),
});
export type RideDriverDisplayReviewItem = z.infer<typeof rideDriverDisplayReviewItemSchema>;
export const rideDriverDisplayReviewPageSchema = z.object({
  items: z.array(rideDriverDisplayReviewItemSchema),
  nextCursor: z.string().nullable(),
});
export type RideDriverDisplayReviewPage = z.infer<typeof rideDriverDisplayReviewPageSchema>;

/** The Driver Card on a member's own page; null when the member has none to show. */
export const rideDriverProfileCardSchema = z.object({ card: rideDriverCardSchema.nullable() });
export type RideDriverProfileCard = z.infer<typeof rideDriverProfileCardSchema>;

export type RideDriverVehicleInput = z.infer<typeof rideDriverVehicleInputSchema>;
export type RideDriverProfileResponse = z.infer<typeof rideDriverProfileResponseSchema>;
export type RideDriverProfileMine = z.infer<typeof rideDriverProfileMineSchema>;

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

export const rideParticipationCancelReasonSchema = z.enum([
  "PASSENGER",
  "DRIVER",
  "RIDE_ENDED",
  "EXPIRED",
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

/** `near=latitude,longitude`: Rides whose public destination is around that point. */
export const rideNearQuerySchema = z
  .string()
  .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)
  .transform((value) => {
    const [latitude = NaN, longitude = NaN] = value.split(",").map(Number);
    return { latitude, longitude };
  })
  .refine(isGeographicCoordinates);

/** At most this many declared stops per Offer: the product limit, below the routing gateway's technical capacity. */
export const RIDE_MAX_WAYPOINTS = 20;

export const rideWaypointInputSchema = z
  .object({
    sequence: z.number().int().min(0).max(100),
    placeId: idSchema.optional().nullable(),
    areaLabel: areaLabelSchema,
    // A custom stop's own point, chosen with the shared picker. A Place stop takes the Place's coordinates.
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
    if (value.placeId && value.latitude != null) {
      context.addIssue({
        code: "custom",
        message: "A Place stop uses the Place's coordinates",
      });
    }
  });

export const rideOfferCompleteSchema = z.object({ early: z.boolean().optional() }).strict();

export const rideOfferCreateSchema = z.object({
  /** One publish attempt; resending it returns the ride already posted. */
  idempotencyKey: z.string().uuid().optional(),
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
  vehicleYear: vehicleYearSchema,
  registeredVehicleReviewedAt: z.string().datetime().optional(),
  note: noteSchema,
  waypoints: z.array(rideWaypointInputSchema).max(RIDE_MAX_WAYPOINTS).optional().default([]),
});

// A journey leg is established at creation. Any update that sets, changes or removes it is rejected.
// Create defaults (context, compensation) are not inherited: a partial edit must not rewrite stored values.
export const rideOfferUpdateSchema = rideOfferCreateSchema
  .omit({
    idempotencyKey: true,
    matchDayLeg: true,
    context: true,
    compensationTerms: true,
    waypoints: true,
    registeredVehicleReviewedAt: true,
  })
  .extend({
    context: rideContextSchema.optional(),
    compensationTerms: rideOfferCompensationTermsSchema.optional(),
    waypoints: z.array(rideWaypointInputSchema).max(RIDE_MAX_WAYPOINTS).optional(),
    matchDayLeg: z.never().optional(),
  })
  .partial();

export const rideCommunityKindSchema = z.enum(["HOOMA", "ATHLETES"]);
export type RideCommunityKind = z.infer<typeof rideCommunityKindSchema>;

export const rideCommunityTargetsSchema = z
  .object({
    communityIds: z.array(idSchema).max(100),
    athletesCommunityIds: z.array(idSchema).max(100).optional(),
  })
  .strict();

export type RideCommunityTargets = z.infer<typeof rideCommunityTargetsSchema>;

export const rideRequestAudienceScopeSchema = z.enum(["GLOBAL", "COMMUNITY", "DRIVER"]);

export const rideRequestAudienceCommandSchema = z
  .discriminatedUnion("scope", [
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
      rideCommunityTargetsSchema.extend({
        scope: z.literal("COMMUNITY"),
        selection: z.literal("SELECTED"),
        communityIds: z.array(idSchema).max(100),
      }),
      z
        .object({
          scope: z.literal("COMMUNITY"),
          selection: z.literal("ALL_CURRENT"),
        })
        .strict(),
    ]),
  ])
  .refine(
    (value) =>
      value.scope !== "COMMUNITY" ||
      value.selection !== "SELECTED" ||
      value.communityIds.length + (value.athletesCommunityIds?.length ?? 0) > 0,
    { message: "Select at least one community" },
  );

/** "Plan a Trip With Me": only this driver may see and answer the Request. Chosen once, at creation. */
export const rideRequestDriverAudienceCommandSchema = z
  .object({ scope: z.literal("DRIVER"), username: z.string().trim().min(1).max(64) })
  .strict();

const teamNameSchema = z.string().trim().min(1).max(RIDE_TEAM_NAME_MAX_LENGTH);

/** The two teams of a Match Day stadium ride, as typed. Both names or none. */
export const rideTeamsSchema = z
  .object({ teamA: teamNameSchema, teamB: teamNameSchema })
  .strict()
  .refine((teams) => teams.teamA.toLowerCase() !== teams.teamB.toLowerCase(), {
    message: "Enter two different teams",
    path: ["teamB"],
  });

export const rideRequestCreateSchema = z.object({
  /** One publish attempt; resending it returns the ride already posted. */
  idempotencyKey: z.string().uuid().optional(),
  context: rideContextSchema.default("MATCHDAY"),
  destination: rideDestinationSchema,
  pickupAreaLabel: areaLabelSchema,
  pickupLocation: ridePickupInputSchema.nullable().optional(),
  matchDayLeg: rideMatchDayLegSchema.optional(),
  endpointPolicy: rideEndpointPolicySchema.optional(),
  /** Accepted only when the Match Day venue is a stadium. */
  teams: rideTeamsSchema.optional(),
  desiredDepartureAt: z.string().datetime(),
  passengerCount: z.number().int().positive(),
  compensationTerms: rideRequestCompensationTermsSchema.default({ type: "FREE" }),
  note: noteSchema,
  expiresAt: z.string().datetime(),
  audience: z
    .union([rideRequestDriverAudienceCommandSchema, rideRequestAudienceCommandSchema])
    .default({ scope: "GLOBAL" }),
});

// Journey identity (matchDayLeg, endpointPolicy) is established at creation. Any update that sets, changes or removes it is rejected.
// Create defaults (context, compensation, audience) are not inherited: a partial edit must not rewrite stored values.
export const rideRequestUpdateSchema = rideRequestCreateSchema
  .omit({
    idempotencyKey: true,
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
    /** Null takes the teams off the ride again. */
    teams: rideTeamsSchema.nullable().optional(),
    matchDayLeg: z.never().optional(),
    endpointPolicy: z.never().optional(),
  })
  .partial();

export const rideParticipationRequestSchema = z.object({
  seatCount: z.number().int().positive(),
  /** The `termsVersion` of the Offer the passenger was shown; the request is refused if the terms have changed. */
  // Optional only so clients predating M4 receive a domain conflict; the server never adopts a missing version.
  termsVersion: z.number().int().positive().optional(),
  /** A declared stop to be dropped at (its `sequence`); omitted means the Offer destination. */
  dropoffSequence: z.number().int().min(0).max(100).optional(),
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

/** A declared stop with its point: owner and accepted passengers only. Never part of a public read. */
export const rideStopSchema = z.object({
  sequence: z.number().int().min(0),
  placeId: idSchema.nullable(),
  areaLabel: z.string().min(1),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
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
  vehicleYear: z.number().int().min(1886).max(2200).nullable(),
  note: z.string().nullable(),
  hasVehiclePhoto: z.boolean(),
  waypoints: z.array(rideWaypointSchema),
  /** Changes whenever origin, destination, departure, stops, compensation or vehicle change. */
  termsVersion: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

/** The agreed label is a booking snapshot; exact stop points remain on the authorized /stops read. */
export const rideAgreedDropoffSchema = z.object({ label: z.string().min(1) });

export const rideParticipationSchema = z.object({
  id: idSchema,
  rideOfferId: idSchema,
  passengerUserId: idSchema,
  seatCount: z.number().int().positive(),
  status: rideParticipationStatusSchema,
  requestedAt: z.string().datetime(),
  respondedAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
  cancelReason: rideParticipationCancelReasonSchema.nullable(),
  completedAt: z.string().datetime().nullable(),
  driverConfirmedPickupAt: z.string().datetime().nullable(),
  passengerConfirmedPickupAt: z.string().datetime().nullable(),
  /** Null: the seat was booked before drop-offs were recorded, so the agreed drop-off is unknown. */
  dropoff: rideAgreedDropoffSchema.nullable(),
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
  completedAt: z.string().datetime().nullable(),
  endedEarlyAt: z.string().datetime().nullable(),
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

const rideTeamsReadSchema = z.object({ teamA: z.string().min(1), teamB: z.string().min(1) });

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
  /** Saved journey direction, enums only: no pickup place, event or coordinates. */
  matchDayLeg: rideMatchDayLegSchema.nullable().optional(),
  endpointPolicy: rideEndpointPolicySchema.nullable().optional(),
  /** Null: not a stadium ride, or posted before teams were recorded. */
  teams: rideTeamsReadSchema.nullable().optional(),
  /**
   * The authorized public destination point, present only on a single Request read and only when
   * the destination is eligible and has valid coordinates. Never a pickup or other private point.
   */
  destinationLocation: publicRideMapLocationSchema.nullable().optional(),
  expiresAt: z.string().datetime(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const rideRequestAudienceCommunitySchema = z.object({
  kind: z.literal("ATHLETES").optional(),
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
      scope: z.literal("DRIVER"),
      /** Null once the invited driver's account is gone. */
      driver: z.object({ displayName: z.string(), username: z.string() }).nullable(),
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

export const rideCommunityBoardQuerySchema = z
  .object({
    view: z.literal("board"),
    kind: rideCommunityKindSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict();

export const rideCommunityBoardOfferSchema = z
  .object({
    id: idSchema,
    destinationLabel: z.string().min(1),
    originAreaLabel: z.string().min(1),
    departureAt: z.string().datetime(),
    availableSeats: z.number().int().positive(),
    hasVehiclePhoto: z.literal(true).optional(),
  })
  .strict();

export type RideCommunityBoardOffer = z.infer<typeof rideCommunityBoardOfferSchema>;

export const rideCommunityBoardFeedSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: idSchema,
            status: z.literal("OPEN"),
            destinationLabel: z.string().min(1),
            pickupAreaLabel: z.string().min(1),
            desiredDepartureAt: z.string().datetime(),
            passengerCount: z.number().int().positive(),
            expiresAt: z.string().datetime(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();

export type RideCommunityBoardFeed = z.infer<typeof rideCommunityBoardFeedSchema>;

export const rideCommunityBoardWithOffersSchema = rideCommunityBoardFeedSchema.extend({
  offers: z.array(rideCommunityBoardOfferSchema).max(100).optional(),
});

export const rideMineQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offerCursor: idSchema.optional(),
  requestCursor: idSchema.optional(),
  participationCursor: idSchema.optional(),
  /**
   * `active` narrows the list to live accepted Rides (a driver-selection Request that is MATCHED), so
   * a participant's open Rides are found directly rather than by paging through history.
   */
  selection: z.literal("active").optional(),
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
export type RideTeams = z.infer<typeof rideTeamsSchema>;
export type RideRequestStatus = z.infer<typeof rideRequestStatusSchema>;
export type RideRequestAudienceScope = z.infer<typeof rideRequestAudienceScopeSchema>;
export type RideRequestAudienceCommand = z.infer<typeof rideRequestAudienceCommandSchema>;
export type RideRequestAudienceCommunity = z.infer<typeof rideRequestAudienceCommunitySchema>;
export type RideRequestOwnerAudience = z.infer<typeof rideRequestOwnerAudienceSchema>;
export type RideParticipationStatus = z.infer<typeof rideParticipationStatusSchema>;
export type RideParticipationCancelReason = z.infer<typeof rideParticipationCancelReasonSchema>;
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
export type RideStop = z.infer<typeof rideStopSchema>;
export type RideAgreedDropoff = z.infer<typeof rideAgreedDropoffSchema>;
export type PublicRideMapLocation = z.infer<typeof publicRideMapLocationSchema>;
export type PublicRideOffer = z.infer<typeof publicRideOfferSchema>;
export type RideParticipation = z.infer<typeof rideParticipationSchema>;
export type RideOfferComplete = z.infer<typeof rideOfferCompleteSchema>;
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

/**
 * The instant a calculated route's arrival time is based on. SCHEDULED: the Ride's own future
 * departure (UTC ISO), so a later calculation never resets it to now. IMMEDIATE: no scheduled departure
 * applies (the Ride has no recorded actual start), so the viewer-visible basis is the calculation time.
 */
export type RideDepartureBasis =
  { readonly kind: "SCHEDULED"; readonly departureAt: string } | { readonly kind: "IMMEDIATE" };

/** The Offer owner's planned journey: provider geometry, distance and duration plus the ETA basis. */
export type RidePlannedRouteResult =
  | {
      readonly ok: true;
      readonly route: DrivingRoute;
      readonly departureBasis: RideDepartureBasis;
      /** The Offer's public destination as read in the same snapshot the route was calculated for. */
      readonly destination: { readonly label: string } & GeographicCoordinates;
    }
  | { readonly ok: false; readonly reason: "UNAVAILABLE" | "NO_ROUTE" };
