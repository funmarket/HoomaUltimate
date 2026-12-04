import { z } from "zod";
import { cashCurrencySchema } from "./money.js";
import {
  rideContextSchema,
  rideOfferCreateSchema,
  rideRequestCreateSchema,
  publicRideOfferSchema,
  publicRideRequestSchema,
  rideOfferForOwnerSchema,
  rideParticipationSchema,
  rideRequestForOwnerSchema,
  rideCustomDestinationFields,
  rideOfferCompensationTermsSchema,
  ridePlaceDestinationSchema,
  rideRequestCompensationTermsSchema,
} from "./rides.js";

export const rideV2ActorSchema = z.enum(["OFFER", "REQUEST"]);
export type RideV2Actor = z.infer<typeof rideV2ActorSchema>;

type RideProductRules =
  | {
      readonly lifecycle: "TRIP";
      readonly policyAvailability: "VALIDATABLE";
      readonly actors: readonly RideV2Actor[];
      readonly destination: "FOOTBALL_VENUE" | "HOOMA_PLACE" | "ARBITRARY";
      readonly compensation: readonly ("FREE" | "CASH" | "SPLIT_GAS")[];
    }
  | {
      readonly lifecycle: "TRIP";
      readonly policyAvailability: "RESERVED_A2";
      readonly actors: readonly ["REQUEST"];
      readonly destination: "NONE";
      readonly pickup: "CURRENT_GPS_ONLY";
    }
  | {
      readonly lifecycle: "PROVIDER_LISTING";
      readonly policyAvailability: "RESERVED_A3";
      readonly destination: "SERVICE_COVERAGE";
    };

const offerOrRequest = ["OFFER", "REQUEST"] as const;
const freeOrCash = ["FREE", "CASH"] as const;

/** Policy availability is not runtime activation. No V2 commands are exposed in R04. */
export const rideProducts = {
  MATCHDAY_RIDE: {
    lifecycle: "TRIP",
    policyAvailability: "VALIDATABLE",
    actors: offerOrRequest,
    destination: "FOOTBALL_VENUE",
    compensation: freeOrCash,
  },
  HOOMA_RIDE: {
    lifecycle: "TRIP",
    policyAvailability: "VALIDATABLE",
    actors: offerOrRequest,
    destination: "HOOMA_PLACE",
    compensation: freeOrCash,
  },
  ON_MY_WAY: {
    lifecycle: "TRIP",
    policyAvailability: "VALIDATABLE",
    actors: ["OFFER"],
    destination: "ARBITRARY",
    compensation: freeOrCash,
  },
  SPLIT_GAS: {
    lifecycle: "TRIP",
    policyAvailability: "VALIDATABLE",
    actors: ["OFFER"],
    destination: "ARBITRARY",
    compensation: ["SPLIT_GAS"],
  },
  REQUEST_RIDE: {
    lifecycle: "TRIP",
    policyAvailability: "VALIDATABLE",
    actors: ["REQUEST"],
    destination: "ARBITRARY",
    compensation: freeOrCash,
  },
  PICK_ME_UP: {
    lifecycle: "TRIP",
    policyAvailability: "RESERVED_A2",
    actors: ["REQUEST"],
    destination: "NONE",
    pickup: "CURRENT_GPS_ONLY",
  },
  RIDE_SERVICE: {
    lifecycle: "PROVIDER_LISTING",
    policyAvailability: "RESERVED_A3",
    destination: "SERVICE_COVERAGE",
  },
} as const satisfies Record<string, RideProductRules>;

export const rideProductIdSchema = z.enum(rideProductsKeys());
export type RideProductId = keyof typeof rideProducts;

function rideProductsKeys(): RideProductId[] {
  return Object.keys(rideProducts) as RideProductId[];
}

export const rideV2CustomDestinationSchema = z
  .strictObject(rideCustomDestinationFields)
  .superRefine((destination, context) => {
    if ((destination.latitude == null) !== (destination.longitude == null)) {
      context.addIssue({
        code: "custom",
        path: ["latitude"],
        message: "Both destination coordinates are required together",
      });
    }
  });

export const rideV2DestinationSchema = z.discriminatedUnion("type", [
  ridePlaceDestinationSchema,
  rideV2CustomDestinationSchema,
]);

// Use the existing PostgreSQL/Prisma Int capacity, not a new commercial amount limit.
const maxStoredMinorUnits = 2_147_483_647;

export const rideSplitGasTermsSchema = z.strictObject({
  type: z.literal("SPLIT_GAS"),
  amountMinor: z.number().int().positive().max(maxStoredMinorUnits),
  currency: cashCurrencySchema,
  basis: z.literal("PER_SEAT"),
});

export const rideV2OfferTermsSchema = z
  .union([rideOfferCompensationTermsSchema, rideSplitGasTermsSchema])
  .refine(fitsStoredMinorUnits);
export const rideV2RequestTermsSchema =
  rideRequestCompensationTermsSchema.refine(fitsStoredMinorUnits);

function fitsStoredMinorUnits(
  terms: { type: "FREE" } | { type: "CASH" | "SPLIT_GAS"; amountMinor: number },
): boolean {
  return terms.type === "FREE" || terms.amountMinor <= maxStoredMinorUnits;
}

export const rideV2MatchIdSchema = z.string().trim().min(1);

// Structural contracts only. The Ride-owned policy checks product combinations and owner facts.
const rideV2ProductFields = {
  productId: rideProductIdSchema,
  destination: rideV2DestinationSchema,
  matchEventId: rideV2MatchIdSchema.nullable().optional(),
};

const rideV2TripShapeSchema = z.discriminatedUnion("actor", [
  z.strictObject({
    actor: z.literal("OFFER"),
    ...rideV2ProductFields,
    compensationTerms: rideV2OfferTermsSchema,
  }),
  z.strictObject({
    actor: z.literal("REQUEST"),
    ...rideV2ProductFields,
    compensationTerms: rideV2RequestTermsSchema,
  }),
]);

export type RideV2ProductConflict =
  | "DESTINATION_FORBIDDEN"
  | "PRODUCT_UNAVAILABLE"
  | "ACTOR_INCOMPATIBLE"
  | "COMPENSATION_INCOMPATIBLE"
  | "DESTINATION_INCOMPATIBLE"
  | "MATCH_CONTEXT_INVALID";

type RideV2TripShape = z.infer<typeof rideV2TripShapeSchema>;

/** Checks only supplied structural choices, never Place or Event eligibility. */
export function rideV2ProductConflict(input: {
  productId: RideProductId;
  actor: unknown;
  hasDestination: boolean;
  destinationKind?: RideV2TripShape["destination"]["type"];
  compensationKind?: RideV2TripShape["compensationTerms"]["type"];
  hasMatch?: boolean;
}): RideV2ProductConflict | undefined {
  const rules = rideProducts[input.productId];
  if (rules.policyAvailability === "RESERVED_A2" && input.hasDestination) {
    return "DESTINATION_FORBIDDEN";
  }
  if (rules.policyAvailability !== "VALIDATABLE") return "PRODUCT_UNAVAILABLE";
  if (!rules.actors.some((actor) => actor === input.actor)) return "ACTOR_INCOMPATIBLE";
  if (
    input.compensationKind &&
    !rules.compensation.some((kind) => kind === input.compensationKind)
  ) {
    return "COMPENSATION_INCOMPATIBLE";
  }
  if (input.destinationKind === "CUSTOM" && rules.destination !== "ARBITRARY") {
    return "DESTINATION_INCOMPATIBLE";
  }
  if (input.hasMatch && rules.destination !== "FOOTBALL_VENUE") return "MATCH_CONTEXT_INVALID";
  return undefined;
}

export const rideV2TripInputSchema = rideV2TripShapeSchema.superRefine((input, context) => {
  const conflict = rideV2ProductConflict({
    productId: input.productId,
    actor: input.actor,
    hasDestination: true,
    destinationKind: input.destination.type,
    compensationKind: input.compensationTerms.type,
    hasMatch: input.matchEventId != null,
  });
  if (conflict) context.addIssue({ code: "custom", message: conflict, params: { conflict } });
});

/** Omit to preserve. Null clears a match; null for required fields is rejected by effective validation. */
export const rideV2TripPatchSchema = z.strictObject({
  destination: rideV2DestinationSchema.nullable().optional(),
  matchEventId: rideV2MatchIdSchema.nullable().optional(),
  compensationTerms: z
    .union([rideV2OfferTermsSchema, rideV2RequestTermsSchema])
    .nullable()
    .optional(),
});

export type RideV2TripInput = z.infer<typeof rideV2TripInputSchema>;
export type RideV2TripPatch = z.infer<typeof rideV2TripPatchSchema>;

/** Decode only identity from a trusted legacy projection. Does not reinterpret or mutate the record. */
export const legacyRideIdentitySchema = z
  .strictObject({
    id: z.string().min(1),
    context: rideContextSchema,
  })
  .transform(({ id, context }) => ({ kind: "LEGACY" as const, id, context }));

export const rideDestinationCatalogueQuerySchema = z.strictObject({
  product: rideProductIdSchema.refine(
    (product) => rideProducts[product].policyAvailability === "VALIDATABLE",
  ),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().trim().min(1).max(128).optional(),
  limit: z
    .string()
    .regex(/^(?:[1-9]|[1-4][0-9]|50)$/)
    .transform(Number)
    .optional(),
});

export interface RideDestinationCatalogue {
  readonly items: readonly {
    readonly placeId: string;
    readonly name: string;
    readonly city: string | null;
    readonly latitude: number;
    readonly longitude: number;
  }[];
  readonly nextCursor: string | null;
}

const offerV2Fields = rideOfferCreateSchema
  .omit({
    context: true,
    destination: true,
    compensationTerms: true,
  })
  .strict();
const requestV2Fields = rideRequestCreateSchema
  .omit({
    context: true,
    destination: true,
    compensationTerms: true,
  })
  .strict();

export const rideV2OfferCreateSchema = offerV2Fields.extend({
  ...rideV2ProductFields,
  compensationTerms: rideV2OfferTermsSchema,
});
export const rideV2RequestCreateSchema = requestV2Fields.extend({
  ...rideV2ProductFields,
  compensationTerms: rideV2RequestTermsSchema,
});
export const rideV2OfferUpdateSchema = offerV2Fields
  .omit({ waypoints: true })
  .partial()
  .extend({
    ...rideV2TripPatchSchema.shape,
    waypoints: rideOfferCreateSchema.shape.waypoints.removeDefault(),
  });
export const rideV2RequestUpdateSchema = requestV2Fields
  .omit({ audience: true })
  .partial()
  .extend({
    ...rideV2TripPatchSchema.shape,
    audience: rideRequestCreateSchema.shape.audience.removeDefault().optional(),
  });

export type RideV2OfferFields = z.input<typeof offerV2Fields>;
export type RideV2RequestFields = z.input<typeof requestV2Fields>;
export type RideV2OfferCreate = z.input<typeof rideV2OfferCreateSchema>;
export type RideV2RequestCreate = z.input<typeof rideV2RequestCreateSchema>;
export type RideV2OfferUpdate = z.output<typeof rideV2OfferUpdateSchema>;
export type RideV2RequestUpdate = z.output<typeof rideV2RequestUpdateSchema>;
export type RideV2ProductReadback = {
  readonly id: string;
  readonly kind: "V2";
  readonly trip: RideV2TripInput;
};

export type RideV2FieldsPatch<T> = { [K in keyof T]?: T[K] | undefined };

export const rideV2ListQuerySchema = z.strictObject({
  product: rideDestinationCatalogueQuerySchema.shape.product.optional(),
  destinationPlaceId: z.string().trim().min(1).max(128).optional(),
  cursor: rideDestinationCatalogueQuerySchema.shape.cursor,
  limit: rideDestinationCatalogueQuerySchema.shape.limit,
});

export type RideV2ListQuery = z.output<typeof rideV2ListQuerySchema>;

function rideV2ProjectionFields<T extends z.ZodType>(terms: T) {
  return { kind: z.literal("V2"), productId: rideProductIdSchema, compensationTerms: terms };
}

export const publicRideV2OfferSchema = publicRideOfferSchema
  .omit({ context: true })
  .extend(rideV2ProjectionFields(rideV2OfferTermsSchema));
export const publicRideV2RequestSchema = publicRideRequestSchema
  .omit({ context: true })
  .extend(rideV2ProjectionFields(rideV2RequestTermsSchema));
export const ownerRideV2OfferSchema = rideOfferForOwnerSchema.omit({ context: true }).extend({
  ...rideV2ProjectionFields(rideV2OfferTermsSchema),
  matchEventId: rideV2MatchIdSchema.nullable(),
});
export const ownerRideV2RequestSchema = rideRequestForOwnerSchema.omit({ context: true }).extend({
  ...rideV2ProjectionFields(rideV2RequestTermsSchema),
  matchEventId: rideV2MatchIdSchema.nullable(),
});
export type PublicRideV2Offer = z.output<typeof publicRideV2OfferSchema>;
export type PublicRideV2Request = z.output<typeof publicRideV2RequestSchema>;
export type OwnerRideV2Offer = z.output<typeof ownerRideV2OfferSchema>;
export type OwnerRideV2Request = z.output<typeof ownerRideV2RequestSchema>;
export type RideV2Page<T> = { readonly items: T[]; readonly nextCursor: string | null };

export const mineRideV2OfferSchema = publicRideV2OfferSchema.extend({
  participationCount: z.number().int().nonnegative(),
});
export const rideV2ParticipationForPassengerSchema = rideParticipationSchema.extend({
  offer: publicRideV2OfferSchema,
});
export type MineRideV2Offer = z.output<typeof mineRideV2OfferSchema>;
export type RideV2ParticipationForPassenger = z.output<
  typeof rideV2ParticipationForPassengerSchema
>;
