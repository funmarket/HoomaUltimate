import type {
  RidePickupInput,
  RidePrivateLocation,
  RideRequestForOwner,
} from "@hooma/contracts/rides";

/** The one pickup mode in effect: an approved Place, a published Event, or a private point. */
export type PickupMode = "PLACE" | "EVENT" | "MANUAL";

export interface PickupDraftState {
  readonly pickupMode: PickupMode;
  readonly pickupPlaceId: string;
  readonly pickupEventId: string;
  readonly pickupLocation: RidePrivateLocation | null;
}

/** Only the active mode is sent, so a reference can never override a newly chosen manual point. */
export function pickupSubmissionOf(state: PickupDraftState): RidePickupInput | null {
  if (state.pickupMode === "PLACE")
    return state.pickupPlaceId ? { type: "PLACE", placeId: state.pickupPlaceId } : null;
  if (state.pickupMode === "EVENT")
    return state.pickupEventId ? { type: "EVENT", eventId: state.pickupEventId } : null;
  return state.pickupLocation;
}

/**
 * True while the form still shows the pickup stored on the request. An edit omits the pickup then,
 * so the server keeps the stored point; only a changed pickup (a confirmed device point or a new
 * reference) is sent as a replacement.
 */
export function pickupMatchesStoredOf(
  existingRequest: RideRequestForOwner | null,
  state: PickupDraftState,
): boolean {
  if (!existingRequest) return false;
  const current = pickupSubmissionOf(state);
  if (existingRequest.pickupEventId) {
    return (
      current !== null &&
      "type" in current &&
      current.type === "EVENT" &&
      current.eventId === existingRequest.pickupEventId
    );
  }
  if (existingRequest.pickupPlaceId) {
    return (
      current !== null &&
      "type" in current &&
      current.type === "PLACE" &&
      current.placeId === existingRequest.pickupPlaceId
    );
  }
  const stored = existingRequest.pickupLocation ?? null;
  if (stored === null || current === null) return stored === current;
  if ("type" in current) return false;
  return (
    current.label === stored.label &&
    current.latitude === stored.latitude &&
    current.longitude === stored.longitude
  );
}
