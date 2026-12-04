import type {
  OwnerRideV2Offer,
  OwnerRideV2Request,
  RideProductId,
  RideV2Actor,
} from "@hooma/contracts/ride-products";
import { rideProducts } from "@hooma/contracts/ride-products";
import type {
  RideCompensationBasis,
  RidePrivateLocation,
  RideRequestAudienceCommand,
  RideWaypointInput,
} from "@hooma/contracts/rides";
import { defaultRideCompensationState } from "./RideCompensationFields";
import { minorUnitsToAmountInput, type CashCurrency } from "./ride-money";
import {
  dateTimeInputValue,
  dateTimeInputValueFromIso,
  destinationFormState,
  destinationLabel,
  emptyDestination,
  type DestinationFormState,
} from "./ride-view-model";

export type RideProductDestinationDraft = DestinationFormState & {
  readonly selectionLabel?: string;
  readonly matchEventId?: string | null;
  readonly matchEventLabel?: string;
};

export interface RideProductCompensationDraft {
  kind: "FREE" | "CASH" | "SPLIT_GAS";
  amount: string;
  currency: CashCurrency;
  basis: RideCompensationBasis;
}

export interface RideProductDraft {
  readonly productId: RideProductId;
  readonly actor: RideV2Actor;
  readonly ownerDates?: { departureAt: string; expiryAt?: string };
  destination: RideProductDestinationDraft;
  areaLabel: string;
  privateLocation: RidePrivateLocation | null;
  departureAt: string;
  expiryAt: string;
  seats: string;
  compensation: RideProductCompensationDraft;
  note: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleColor: string;
  waypoints: RideWaypointInput[];
  /** Null on edit preserves the existing membership snapshot, not current membership. */
  audience: RideRequestAudienceCommand | null;
  audienceLabel: string;
}

export function newRideProductDraft(
  productId: RideProductId,
  actor: RideV2Actor,
): RideProductDraft {
  const rules = rideProducts[productId];
  const destination: RideProductDestinationDraft =
    rules.destination === "FOOTBALL_VENUE" || rules.destination === "HOOMA_PLACE"
      ? { ...emptyDestination, type: "PLACE" }
      : { ...emptyDestination };
  return {
    productId,
    actor,
    destination,
    areaLabel: "",
    privateLocation: null,
    departureAt: dateTimeInputValue(90),
    expiryAt: actor === "REQUEST" ? dateTimeInputValue(24 * 60) : "",
    seats: actor === "OFFER" ? "2" : "1",
    compensation: {
      kind: productId === "SPLIT_GAS" ? "SPLIT_GAS" : "FREE",
      amount: "",
      currency: defaultRideCompensationState.currency,
      basis: defaultRideCompensationState.basis,
    },
    note: "",
    vehicleMake: "",
    vehicleModel: "",
    vehicleColor: "",
    waypoints: [],
    audience: { scope: "GLOBAL" },
    audienceLabel: "Everyone",
  };
}

export function rideProductDraftFromOwner(
  actor: RideV2Actor,
  owner: OwnerRideV2Offer | OwnerRideV2Request,
): RideProductDraft {
  const draft = newRideProductDraft(owner.productId, actor);
  const terms = owner.compensationTerms;
  const common = {
    ...draft,
    destination: {
      ...destinationFormState(owner.destination, owner.customDestinationLocation),
      selectionLabel: destinationLabel(owner.destination),
      matchEventId: owner.matchEventId,
    },
    note: owner.note ?? "",
    compensation:
      terms.type === "FREE"
        ? { ...draft.compensation, kind: "FREE" as const }
        : {
            kind: terms.type,
            amount: minorUnitsToAmountInput(terms.amountMinor, terms.currency),
            currency: terms.currency,
            basis: "basis" in terms ? terms.basis : ("PER_SEAT" as const),
          },
  };
  if (actor === "OFFER" && "driverUserId" in owner) {
    return {
      ...common,
      ownerDates: { departureAt: owner.departureAt },
      areaLabel: owner.originAreaLabel,
      privateLocation: owner.originLocation ?? null,
      departureAt: dateTimeInputValueFromIso(owner.departureAt),
      seats: String(owner.totalSeats),
      vehicleMake: owner.vehicleMake ?? "",
      vehicleModel: owner.vehicleModel ?? "",
      vehicleColor: owner.vehicleColor ?? "",
      waypoints: owner.waypoints.map(({ sequence, placeId, areaLabel }) => ({
        sequence,
        placeId,
        areaLabel,
      })),
    };
  }
  if (actor === "REQUEST" && "requesterUserId" in owner) {
    const community = owner.audience.scope === "COMMUNITY";
    return {
      ...common,
      ownerDates: { departureAt: owner.desiredDepartureAt, expiryAt: owner.expiresAt },
      areaLabel: owner.pickupAreaLabel,
      privateLocation: owner.pickupLocation ?? null,
      departureAt: dateTimeInputValueFromIso(owner.desiredDepartureAt),
      expiryAt: dateTimeInputValueFromIso(owner.expiresAt),
      seats: String(owner.passengerCount),
      audience: community ? null : { scope: "GLOBAL" },
      audienceLabel:
        owner.audience.scope === "GLOBAL"
          ? "Everyone"
          : owner.audience.communities.map(({ name }) => name).join(", ") || "Saved communities",
    };
  }
  throw new Error("The saved Ride does not match this editor.");
}
