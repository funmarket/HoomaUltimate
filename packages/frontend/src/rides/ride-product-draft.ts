import type {
  RideV2OfferCreate,
  RideV2OfferUpdate,
  RideV2ProductConflict,
  RideV2RequestCreate,
  RideV2RequestUpdate,
} from "@hooma/contracts/ride-products";
import {
  rideProducts,
  rideV2OfferCreateSchema,
  rideV2OfferUpdateSchema,
  rideV2ProductConflict,
  rideV2RequestCreateSchema,
  rideV2RequestUpdateSchema,
} from "@hooma/contracts/ride-products";
import {
  buildRideOfferCompensationTerms,
  buildRideRequestCompensationTerms,
} from "./RideCompensationFields";
import { SUPPORTED_CASH_CURRENCIES, amountToMinorUnits } from "./ride-money";
import type { RideProductDraft } from "./ride-product-draft-state";
import { dateTimeInputValueFromIso, destinationInput, toIsoDateTime } from "./ride-view-model";

export { newRideProductDraft, rideProductDraftFromOwner } from "./ride-product-draft-state";
export type {
  RideProductCompensationDraft,
  RideProductDestinationDraft,
  RideProductDraft,
} from "./ride-product-draft-state";

export type PreparedRideProductDraft =
  | { actor: "OFFER"; mode: "create"; payload: RideV2OfferCreate }
  | { actor: "OFFER"; mode: "edit"; payload: RideV2OfferUpdate }
  | { actor: "REQUEST"; mode: "create"; payload: RideV2RequestCreate }
  | { actor: "REQUEST"; mode: "edit"; payload: RideV2RequestUpdate };

const conflictMessage: Record<RideV2ProductConflict, string> = {
  DESTINATION_FORBIDDEN: "This Ride product does not accept a destination.",
  PRODUCT_UNAVAILABLE: "This Ride product is unavailable.",
  ACTOR_INCOMPATIBLE: "This Ride product does not support that action.",
  COMPENSATION_INCOMPATIBLE: "Choose compensation supported by this Ride product.",
  DESTINATION_INCOMPATIBLE: "Choose a destination from the Ride catalogue.",
  MATCH_CONTEXT_INVALID: "Only a Match Day Ride can include a match.",
};

const fieldLabel: Record<string, string> = {
  destination: "Destination",
  matchEventId: "Match",
  originAreaLabel: "Origin area",
  originLocation: "Private origin",
  pickupAreaLabel: "Pickup area",
  pickupLocation: "Private pickup",
  totalSeats: "Total seats",
  passengerCount: "Passengers",
  compensationTerms: "Compensation",
  vehicleMake: "Vehicle make",
  vehicleModel: "Vehicle model",
  vehicleColor: "Vehicle color",
  note: "Note",
  waypoints: "Waypoints",
  audience: "Audience",
  expiresAt: "Request expiry",
};

function parsedInput<T>(
  result:
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] };
      },
): T {
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const label = fieldLabel[String(issue?.path[0])];
  throw new Error(
    issue ? (label ? `${label}: ${issue.message}` : issue.message) : "Check the Ride details.",
  );
}

function parseDate(value: string, label: string, saved?: string): string {
  if (saved) return saved;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)))
    throw new Error(`Enter a valid ${label}.`);
  const iso = toIsoDateTime(value);
  if (dateTimeInputValueFromIso(iso) !== value) throw new Error(`Enter a valid ${label}.`);
  return iso;
}

function preparedFields(draft: RideProductDraft, original?: RideProductDraft) {
  const destination = destinationInput(draft.destination);
  const matchEventId = draft.destination.matchEventId ?? null;
  const conflict = rideV2ProductConflict({
    productId: draft.productId,
    actor: draft.actor,
    hasDestination: true,
    ...(destination.type === "EVENT" ? {} : { destinationKind: destination.type }),
    compensationKind: draft.compensation.kind,
    hasMatch: matchEventId !== null,
  });
  if (conflict) throw new Error(conflictMessage[conflict]);
  if (
    destination.type === "EVENT" ||
    (destination.type === "PLACE" && !destination.placeId) ||
    (destination.type === "CUSTOM" && !destination.customDestinationLabel)
  ) {
    throw new Error("Choose or enter a destination before continuing.");
  }
  if (!draft.areaLabel.trim())
    throw new Error(draft.actor === "OFFER" ? "Enter an origin area." : "Enter a pickup area.");
  const seats = Number(draft.seats);
  if (!/^\d+$/.test(draft.seats.trim()) || !Number.isSafeInteger(seats) || seats < 1)
    throw new Error(
      draft.actor === "OFFER"
        ? "Enter a positive whole-number seat count."
        : "Enter a positive whole-number passenger count.",
    );
  if (
    draft.compensation.kind !== "FREE" &&
    !SUPPORTED_CASH_CURRENCIES.some((x) => x === draft.compensation.currency)
  )
    throw new Error("Choose a supported currency.");
  const departureAt = parseDate(
    draft.departureAt,
    "departure time",
    draft.departureAt === original?.departureAt ? original.ownerDates?.departureAt : undefined,
  );
  return {
    destination,
    matchEventId,
    departureAt,
    seats,
    note: draft.note.trim() || null,
  };
}

function offerPayload(draft: RideProductDraft, original?: RideProductDraft) {
  const fields = preparedFields(draft, original);
  const money = draft.compensation;
  if (money.kind === "SPLIT_GAS" && money.basis !== "PER_SEAT")
    throw new Error("Split Gas must use a per-seat contribution.");
  const compensationTerms =
    money.kind === "SPLIT_GAS"
      ? {
          type: "SPLIT_GAS" as const,
          currency: money.currency,
          amountMinor: amountToMinorUnits(money.amount, money.currency),
          basis: "PER_SEAT" as const,
        }
      : buildRideOfferCompensationTerms({ ...money, type: money.kind });
  return parsedInput(
    rideV2OfferCreateSchema.safeParse({
      productId: draft.productId,
      destination: fields.destination,
      matchEventId: fields.matchEventId,
      originAreaLabel: draft.areaLabel,
      originLocation: draft.privateLocation,
      departureAt: fields.departureAt,
      totalSeats: fields.seats,
      compensationTerms,
      vehicleMake: draft.vehicleMake.trim() || null,
      vehicleModel: draft.vehicleModel.trim() || null,
      vehicleColor: draft.vehicleColor.trim() || null,
      note: fields.note,
      waypoints: draft.waypoints.map((waypoint) => ({
        ...waypoint,
        placeId: waypoint.placeId ?? null,
      })),
    }),
  );
}

function requestPayload(draft: RideProductDraft, original?: RideProductDraft) {
  const fields = preparedFields(draft, original);
  const money = draft.compensation;
  if (money.kind === "SPLIT_GAS") throw new Error(conflictMessage.COMPENSATION_INCOMPATIBLE);
  return parsedInput(
    rideV2RequestCreateSchema.safeParse({
      productId: draft.productId,
      destination: fields.destination,
      matchEventId: fields.matchEventId,
      pickupAreaLabel: draft.areaLabel,
      pickupLocation: draft.privateLocation,
      desiredDepartureAt: fields.departureAt,
      passengerCount: fields.seats,
      compensationTerms: buildRideRequestCompensationTerms({ ...money, type: money.kind }),
      note: fields.note,
      expiresAt: parseDate(
        draft.expiryAt,
        "expiry time",
        draft.expiryAt === original?.expiryAt ? original.ownerDates?.expiryAt : undefined,
      ),
      // The command is stripped from a patch when retaining the saved audience.
      audience: draft.audience ?? { scope: "GLOBAL" },
    }),
  );
}

/** Both sides are normalized by the same strict canonical schema before comparison. */
function changedFields<T extends object>(
  before: T,
  after: T,
  excluded: ReadonlyArray<keyof T>,
): Partial<T> {
  const result: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (!excluded.includes(key) && JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      result[key] = after[key];
    }
  }
  return result;
}

export function prepareRideProductDraft(
  draft: RideProductDraft,
  original?: RideProductDraft,
  now = Date.now(),
): PreparedRideProductDraft {
  if (rideProducts[draft.productId].policyAvailability !== "VALIDATABLE")
    throw new Error(conflictMessage.PRODUCT_UNAVAILABLE);
  if (original && (original.productId !== draft.productId || original.actor !== draft.actor))
    throw new Error("A saved Ride cannot change its product or actor.");

  if (draft.actor === "OFFER") {
    const next = offerPayload(draft, original);
    if (Date.parse(original?.ownerDates?.departureAt ?? next.departureAt) <= now)
      throw new Error("Ride offer departure must be in the future.");
    if (Date.parse(next.departureAt) <= now)
      throw new Error("Ride offer departure must be in the future.");
    if (!original) return { actor: "OFFER", mode: "create", payload: next };
    const before = offerPayload(original, original);
    return {
      actor: "OFFER",
      mode: "edit",
      payload: parsedInput(
        rideV2OfferUpdateSchema.safeParse(changedFields(before, next, ["productId"])),
      ),
    };
  }

  if (!original && draft.audience === null)
    throw new Error("Choose an audience before continuing.");
  const next = requestPayload(draft, original);
  if (Date.parse(original?.ownerDates?.expiryAt ?? next.expiresAt) <= now)
    throw new Error("Ride request expiry must be in the future.");
  if (Date.parse(next.expiresAt) <= now)
    throw new Error("Ride request expiry must be in the future.");
  if (!original) return { actor: "REQUEST", mode: "create", payload: next };
  const before = requestPayload(original, original);
  return {
    actor: "REQUEST",
    mode: "edit",
    payload: parsedInput(
      rideV2RequestUpdateSchema.safeParse({
        ...changedFields(before, next, ["productId", "audience"]),
        ...(draft.audience !== null &&
        JSON.stringify(draft.audience) !== JSON.stringify(original.audience)
          ? { audience: next.audience }
          : {}),
      }),
    ),
  };
}
