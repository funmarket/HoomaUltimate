import { useCallback, useState } from "react";
import type {
  RidePickupInput,
  RidePrivateLocation,
  RideRequestForOwner,
} from "@hooma/contracts/rides";
import type { PickupMode } from "./pickup";
import { usePickMeUp } from "./usePickMeUp";

/** Where the passenger is picked up: the one mode in effect and its one value. */
export function useRequestPickup({ editing }: { readonly editing: boolean }) {
  const [pickupMode, setPickupMode] = useState<PickupMode>("MANUAL");
  const [pickupPlaceId, setPickupPlaceId] = useState("");
  const [pickupEventId, setPickupEventId] = useState("");
  const [pickupAreaLabel, setPickupAreaLabel] = useState("");
  const [pickupLocation, setPickupLocation] = useState<RidePrivateLocation | null>(null);
  const currentPosition = usePickMeUp({ editing, setPickupLocation, setPickupAreaLabel });
  /** One pickup mode is active at a time. Switching clears every other reference and manual point. */
  function choosePickupMode(next: PickupMode) {
    if (next === pickupMode) return;
    currentPosition.reset();
    setPickupMode(next);
    setPickupPlaceId("");
    setPickupEventId("");
    setPickupAreaLabel("");
    setAddressText("");
    setPickupLocation(null);
  }
  // The typed address is private until a map point is confirmed; the public area is separate.
  const [addressText, setAddressText] = useState("");
  /** Only the active mode is sent, so a reference can never override a newly chosen manual point. */
  function pickupSubmission(): RidePickupInput | null {
    if (pickupMode === "PLACE")
      return pickupPlaceId ? { type: "PLACE", placeId: pickupPlaceId } : null;
    if (pickupMode === "EVENT")
      return pickupEventId ? { type: "EVENT", eventId: pickupEventId } : null;
    return pickupLocation;
  }

  /**
   * True while the form still shows the pickup stored on the request. An edit omits the pickup then,
   * so the server keeps the stored point; only a changed pickup (a confirmed device point or a new
   * reference) is sent as a replacement.
   */
  function pickupMatchesStored(existingRequest: RideRequestForOwner | null): boolean {
    if (!existingRequest) return false;
    const current = pickupSubmission();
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

  /** Shows the pickup stored on a request being edited. */
  const load = useCallback((request: RideRequestForOwner) => {
    setPickupMode(request.pickupEventId ? "EVENT" : request.pickupPlaceId ? "PLACE" : "MANUAL");
    setPickupAreaLabel(request.pickupAreaLabel);
    setPickupLocation(request.pickupLocation ?? null);
    setAddressText(request.pickupLocation?.label ?? request.pickupAreaLabel);
    setPickupPlaceId(request.pickupPlaceId ?? "");
    setPickupEventId(request.pickupEventId ?? "");
  }, []);

  /** Starts from a past trip's public area. The exact point stays the passenger's to confirm. */
  const suggestArea = useCallback((area: string) => {
    setPickupAreaLabel(area);
    setAddressText(area);
  }, []);

  return {
    mode: pickupMode,
    chooseMode: choosePickupMode,
    placeId: pickupPlaceId,
    setPlaceId: setPickupPlaceId,
    eventId: pickupEventId,
    setEventId: setPickupEventId,
    areaLabel: pickupAreaLabel,
    setAreaLabel: setPickupAreaLabel,
    location: pickupLocation,
    setLocation: setPickupLocation,
    addressText,
    setAddressText,
    currentPosition,
    submission: pickupSubmission,
    matchesStored: pickupMatchesStored,
    load,
    suggestArea,
  };
}
