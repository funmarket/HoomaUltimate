import {
  rideProductIdSchema,
  rideProducts,
  rideV2ProductConflict,
  rideV2DestinationSchema,
  rideV2MatchIdSchema,
  rideV2OfferTermsSchema,
  rideV2RequestTermsSchema,
  rideV2TripInputSchema,
  rideV2TripPatchSchema,
  type RideV2ProductConflict,
  type RideV2TripInput,
} from "@hooma/contracts/ride-products";
import { rideLocationReverseInputSchema } from "@hooma/contracts/rides";
import {
  RidePolicyError,
  assertNoRidePaymentFields,
  type RidePolicyErrorCode,
} from "./ride-policy.js";
import {
  assertRideV2DestinationEligibility,
  type RideV2EligibilityFacts,
} from "./ride-product-eligibility.js";

export type { RideV2EligibilityFacts } from "./ride-product-eligibility.js";

const productConflicts = {
  DESTINATION_FORBIDDEN: ["RIDE_DESTINATION_FORBIDDEN", "Pick Me Up does not take a destination"],
  PRODUCT_UNAVAILABLE: ["RIDE_PRODUCT_UNAVAILABLE", "This Ride product is not available"],
  ACTOR_INCOMPATIBLE: ["RIDE_PRODUCT_ACTOR_INCOMPATIBLE", "Product does not allow this actor"],
  COMPENSATION_INCOMPATIBLE: [
    "RIDE_COMPENSATION_INCOMPATIBLE",
    "Product does not allow these advertised terms",
  ],
  DESTINATION_INCOMPATIBLE: [
    "RIDE_DESTINATION_INCOMPATIBLE",
    "This product requires a canonical HOOMA Place",
  ],
  MATCH_CONTEXT_INVALID: [
    "RIDE_MATCH_CONTEXT_INVALID",
    "Match context is only permitted for Match Day Ride",
  ],
} as const satisfies Record<RideV2ProductConflict, readonly [RidePolicyErrorCode, string]>;

function rejectProductConflict(conflict: RideV2ProductConflict): never {
  const [code, message] = productConflicts[conflict];
  throw new RidePolicyError(code, message);
}

function isObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function rejectLegacyContext(input: Record<string, unknown>): void {
  if (Object.hasOwn(input, "context")) {
    throw new RidePolicyError("RIDE_LEGACY_PRODUCT_CONFLICT", "V2 does not accept legacy context");
  }
}

function assertAdvertisedTermsOnly(input: Record<string, unknown>): void {
  // Reuse the existing payment guard, including when schema validation would otherwise
  // report only an unknown field. Strict schemas reject any other extra fields.
  assertNoRidePaymentFields(input);
  if (isObject(input.compensationTerms)) assertNoRidePaymentFields(input.compensationTerms);
}

function assertDestinationShape(input: unknown): void {
  if (input == null) {
    throw new RidePolicyError("RIDE_DESTINATION_REQUIRED", "A trip destination is required");
  }
  if (rideV2DestinationSchema.safeParse(input).success) return;
  if (isObject(input) && input.type === "CUSTOM") {
    const { latitude, longitude } = input;
    if (
      (latitude != null || longitude != null) &&
      !rideLocationReverseInputSchema.safeParse({ latitude, longitude }).success
    ) {
      throw new RidePolicyError(
        "RIDE_COORDINATE_PAIR_INVALID",
        "Custom destination coordinates must be a valid pair when provided",
      );
    }
  }
  throw new RidePolicyError(
    "RIDE_DESTINATION_INCOMPATIBLE",
    "Destination must be one valid Place or custom location",
  );
}

/** R04 validates a product state. It does not supply facts, authorize callers, or write. */
export function validateRideV2Trip(
  candidate: unknown,
  facts: RideV2EligibilityFacts,
): RideV2TripInput {
  const input = isObject(candidate) ? candidate : {};
  rejectLegacyContext(input);

  const product = rideProductIdSchema.safeParse(input.productId);
  if (!product.success) {
    throw new RidePolicyError("RIDE_PRODUCT_INVALID", "An explicit valid V2 product is required");
  }
  const gateConflict = rideV2ProductConflict({
    productId: product.data,
    actor: input.actor,
    hasDestination: input.destination != null,
  });
  if (gateConflict) rejectProductConflict(gateConflict);
  assertAdvertisedTermsOnly(input);
  assertDestinationShape(input.destination);
  if (input.matchEventId !== undefined && input.matchEventId !== null) {
    if (!rideV2MatchIdSchema.safeParse(input.matchEventId).success) {
      throw new RidePolicyError("RIDE_MATCH_CONTEXT_INVALID", "Match identifier is invalid");
    }
  }

  const termsSchema = input.actor === "OFFER" ? rideV2OfferTermsSchema : rideV2RequestTermsSchema;
  const terms = termsSchema.safeParse(input.compensationTerms);
  if (!terms.success) {
    if (
      rideV2OfferTermsSchema.safeParse(input.compensationTerms).success ||
      rideV2RequestTermsSchema.safeParse(input.compensationTerms).success
    ) {
      throw new RidePolicyError(
        "RIDE_COMPENSATION_INCOMPATIBLE",
        "This actor cannot advertise these compensation terms",
      );
    }
    throw new RidePolicyError("RIDE_COMPENSATION_INVALID", "Invalid advertised compensation terms");
  }
  const parsed = rideV2TripInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      if (issue.code !== "custom") continue;
      const conflict = issue.params?.conflict;
      if (typeof conflict === "string" && Object.hasOwn(productConflicts, conflict)) {
        rejectProductConflict(conflict as RideV2ProductConflict);
      }
    }
    throw new RidePolicyError("RIDE_PRODUCT_INPUT_INVALID", "Unexpected V2 trip fields");
  }

  const rules = rideProducts[parsed.data.productId];
  if (rules.policyAvailability !== "VALIDATABLE") rejectProductConflict("PRODUCT_UNAVAILABLE");
  assertRideV2DestinationEligibility(parsed.data, rules.destination, facts);
  return parsed.data;
}

/** Authenticate/select current facts externally; revalidate every field of the resulting state. */
export function applyRideV2TripPatch(
  current: RideV2TripInput,
  patch: unknown,
  facts: RideV2EligibilityFacts,
): RideV2TripInput {
  if (!isObject(patch)) {
    throw new RidePolicyError("RIDE_PRODUCT_INPUT_INVALID", "V2 updates must be an object");
  }
  rejectLegacyContext(patch);
  if (Object.hasOwn(patch, "productId")) {
    throw new RidePolicyError("RIDE_PRODUCT_IMMUTABLE", "Product identity cannot be updated");
  }
  if (Object.hasOwn(patch, "actor")) {
    throw new RidePolicyError("RIDE_ACTOR_IMMUTABLE", "Trip actor cannot be updated");
  }
  assertAdvertisedTermsOnly(patch);
  if (Object.keys(patch).some((key) => !Object.hasOwn(rideV2TripPatchSchema.shape, key))) {
    throw new RidePolicyError("RIDE_PRODUCT_INPUT_INVALID", "Unexpected V2 update fields");
  }

  // Use unparsed replacement fields here so the same validator emits the same
  // error identities for create and effective update. Null is not omission.
  return validateRideV2Trip(
    {
      ...current,
      ...Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)),
    },
    facts,
  );
}
