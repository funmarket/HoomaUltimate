import { useEffect, useState } from "react";
import type { PublicRideMapLocation } from "@hooma/contracts/rides";
import type { createRideApi } from "../api";

/** The approximate destination of an Offer, or null while unknown or unavailable. */
export function useOfferMapLocation(
  api: ReturnType<typeof createRideApi>,
  offerId: string,
  refreshToken: number,
) {
  const [mapLocation, setMapLocation] = useState<PublicRideMapLocation | null>(null);

  // Another Ride starts without a point; a refresh of the same one keeps its map on screen.
  useEffect(() => setMapLocation(null), [api, offerId]);

  useEffect(() => {
    let active = true;
    void api
      .getOfferMapLocation(offerId)
      .then((location) => {
        if (active) setMapLocation(location);
      })
      .catch(() => {
        if (active) setMapLocation(null);
      });
    return () => {
      active = false;
    };
  }, [api, offerId, refreshToken]);

  return mapLocation;
}
