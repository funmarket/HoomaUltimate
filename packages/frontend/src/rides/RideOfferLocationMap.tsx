import type { PublicRideMapLocation } from "@hooma/contracts/rides";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";

export interface RideOfferLocationMapProps {
  readonly label: string;
  readonly location: PublicRideMapLocation | null;
  readonly fallbackUrl: string;
}

export function RideOfferLocationMap({ label, location, fallbackUrl }: RideOfferLocationMapProps) {
  const fallback = (
    <img
      className="ride-map-preview__image"
      src={fallbackUrl}
      alt={`Public Ride map preview for ${label}`}
    />
  );

  if (!hasValidCoordinates(location)) return fallback;

  return (
    <DeferredOsmRasterMap
      latitude={location.latitude}
      longitude={location.longitude}
      label={label}
      failureFallback={fallback}
    />
  );
}

function hasValidCoordinates(
  location: PublicRideMapLocation | null,
): location is PublicRideMapLocation {
  return (
    location !== null &&
    Number.isFinite(location.latitude) &&
    Number.isFinite(location.longitude) &&
    location.latitude >= -90 &&
    location.latitude <= 90 &&
    location.longitude >= -180 &&
    location.longitude <= 180
  );
}
