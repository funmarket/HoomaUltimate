import type { RideOfferCreateInput } from "@hooma/contracts/rides";
import { rideDestinationData } from "../../shared/infrastructure/ride-endpoint-rows.js";
import type { Prisma } from "@hooma/database";
import type { RideOfferUpdateRecord } from "../application/ride-offer.repository.js";

export type OfferTermsInput = Pick<
  RideOfferUpdateRecord,
  | "destination"
  | "originLocation"
  | "originAreaLabel"
  | "originPlaceId"
  | "originEventId"
  | "departureAt"
  | "context"
  | "compensationTerms"
  | "vehicleMake"
  | "vehicleModel"
  | "vehicleColor"
  | "vehicleYear"
  | "waypoints"
>;

export const coordinateKey = (value: Prisma.Decimal | number | null | undefined): string =>
  value === null || value === undefined ? "" : Number(value).toFixed(7);

/**
 * Whether an update changes the agreed booking terms, and whether that change is one a booked seat is protected
 * from. Only a genuinely different value counts: the edit form resubmits every field, so an unchanged value is
 * not a change. Appending stops after the existing ones changes the terms (the version moves) but does not alter
 * any stop a seat could have agreed to, so it stays allowed. Runs inside the Offer lock.
 */
export async function offerTermsChange(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  input: OfferTermsInput,
): Promise<
  | { readonly locked: true; readonly vehicleChanged: boolean }
  | { readonly locked: false; readonly appendFrom: number }
  | null
> {
  const current = await tx.rideOffer.findUniqueOrThrow({
    where: { id: rideOfferId },
    select: {
      context: true,
      eventId: true,
      destinationPlaceId: true,
      customDestinationLabel: true,
      customDestinationLatitude: true,
      customDestinationLongitude: true,
      originAreaLabel: true,
      originLocationLabel: true,
      originLatitude: true,
      originLongitude: true,
      originPlaceId: true,
      originEventId: true,
      departureAt: true,
      compensationType: true,
      compensationAmountMinor: true,
      compensationCurrency: true,
      compensationBasis: true,
      vehicleMake: true,
      vehicleModel: true,
      vehicleColor: true,
      vehicleYear: true,
      waypoints: {
        orderBy: [{ sequence: "asc" }, { id: "asc" }],
        select: {
          sequence: true,
          placeId: true,
          areaLabel: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  });
  let locked = false;
  const differs = (changed: boolean) => {
    if (changed) locked = true;
  };

  if (input.destination) {
    const next = rideDestinationData(input.destination);
    differs(
      next.eventId !== current.eventId ||
        next.destinationPlaceId !== current.destinationPlaceId ||
        next.customDestinationLabel !== current.customDestinationLabel ||
        coordinateKey(next.customDestinationLatitude) !==
          coordinateKey(current.customDestinationLatitude) ||
        coordinateKey(next.customDestinationLongitude) !==
          coordinateKey(current.customDestinationLongitude),
    );
  }
  if (input.originLocation !== undefined) {
    differs(
      (input.originLocation?.label ?? null) !== current.originLocationLabel ||
        coordinateKey(input.originLocation?.latitude) !== coordinateKey(current.originLatitude) ||
        coordinateKey(input.originLocation?.longitude) !== coordinateKey(current.originLongitude) ||
        (input.originPlaceId ?? null) !== current.originPlaceId ||
        (input.originEventId ?? null) !== current.originEventId,
    );
  }
  if (input.originAreaLabel !== undefined) {
    differs(input.originAreaLabel !== current.originAreaLabel);
  }
  if (input.departureAt !== undefined) {
    differs(new Date(input.departureAt).getTime() !== current.departureAt.getTime());
  }
  if (input.context !== undefined) differs(input.context !== current.context);
  if (input.compensationTerms !== undefined) {
    const next = offerCompensationData(input.compensationTerms);
    differs(
      next.compensationType !== current.compensationType ||
        next.compensationAmountMinor !== current.compensationAmountMinor ||
        next.compensationCurrency !== current.compensationCurrency ||
        next.compensationBasis !== current.compensationBasis,
    );
  }
  const vehicleChanged = (
    ["vehicleMake", "vehicleModel", "vehicleColor", "vehicleYear"] as const
  ).some((key) => input[key] !== undefined && (input[key] ?? null) !== current[key]);
  differs(vehicleChanged);

  let appended = false;
  if (input.waypoints !== undefined) {
    const stopKey = (stop: {
      sequence: number;
      placeId?: string | null | undefined;
      areaLabel: string;
      latitude?: Prisma.Decimal | number | null | undefined;
      longitude?: Prisma.Decimal | number | null | undefined;
    }) =>
      [
        stop.sequence,
        stop.placeId ?? "",
        stop.areaLabel,
        coordinateKey(stop.latitude),
        coordinateKey(stop.longitude),
      ].join("|");
    const before = current.waypoints.map(stopKey);
    const after = [...input.waypoints]
      .sort((left, right) => left.sequence - right.sequence)
      .map(stopKey);
    const unchanged = before.length === after.length && before.every((key, i) => key === after[i]);
    const onlyAppended =
      after.length > before.length && before.every((key, index) => key === after[index]);
    if (onlyAppended) appended = true;
    else differs(!unchanged);
  }
  if (locked) return { locked: true, vehicleChanged };
  if (appended) return { locked: false, appendFrom: current.waypoints.length };
  return null;
}

export function offerCompensationData(
  input: NonNullable<RideOfferCreateInput["compensationTerms"]>,
): {
  readonly compensationType: "FREE" | "CASH";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
  readonly compensationBasis: "PER_SEAT" | "TOTAL" | null;
} {
  if (input.type === "FREE") {
    return {
      compensationType: "FREE",
      compensationAmountMinor: null,
      compensationCurrency: null,
      compensationBasis: null,
    };
  }
  return {
    compensationType: "CASH",
    compensationAmountMinor: input.amountMinor,
    compensationCurrency: input.currency,
    compensationBasis: input.basis,
  };
}
