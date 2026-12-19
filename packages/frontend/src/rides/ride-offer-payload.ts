import type {
  RideContext,
  RideOfferCreateInput,
  RideOfferUpdateInput,
  RidePrivateLocation,
} from "@hooma/contracts/rides";
import {
  buildRideOfferCompensationTerms,
  type RideCompensationFormState,
} from "./RideCompensationFields";
import { waypointInputsFromDrafts, type RideStopDraft } from "./RideStopsEditor";
import { destinationInput, toIsoDateTime, type DestinationFormState } from "./ride-view-model";

/** The form values both offer create and edit read. */
export interface RideOfferDraftValues {
  readonly context: RideContext;
  readonly destination: DestinationFormState;
  readonly originAreaLabel: string;
  readonly departureAt: string;
  readonly totalSeats: string;
  readonly compensation: RideCompensationFormState;
  readonly vehicleMake: string;
  readonly vehicleModel: string;
  readonly vehicleYear: string;
  readonly vehicleColor: string;
  readonly note: string;
  readonly stops: readonly RideStopDraft[];
}

/** Offers never choose a Match Day leg, so no payload carries matchDayLeg (immutable once set). */
function sharedInput(
  draft: RideOfferDraftValues,
): Omit<RideOfferCreateInput, "matchDayLeg" | "originLocation"> {
  return {
    context: draft.context,
    destination: destinationInput(draft.destination),
    originAreaLabel: draft.originAreaLabel.trim(),
    departureAt: toIsoDateTime(draft.departureAt),
    totalSeats: Number(draft.totalSeats),
    compensationTerms: buildRideOfferCompensationTerms(draft.compensation),
    vehicleMake: draft.vehicleMake.trim() || null,
    vehicleModel: draft.vehicleModel.trim() || null,
    vehicleYear: draft.vehicleYear ? Number(draft.vehicleYear) : null,
    vehicleColor: draft.vehicleColor.trim() || null,
    note: draft.note.trim() || null,
    waypoints: waypointInputsFromDrafts(draft.stops),
  };
}

/** An edit sends the origin only when the owner changed it. */
export function buildRideOfferUpdateInput(
  draft: RideOfferDraftValues,
  origin: { readonly originLocation: RidePrivateLocation | null } | null,
): RideOfferUpdateInput {
  return origin
    ? { ...sharedInput(draft), originLocation: origin.originLocation }
    : sharedInput(draft);
}

export function buildRideOfferCreateInput(
  draft: RideOfferDraftValues,
  originLocation: RidePrivateLocation | null,
  registeredVehicleReviewedAt: string | undefined,
): RideOfferCreateInput {
  return { ...sharedInput(draft), originLocation, registeredVehicleReviewedAt };
}
