import type { DrivingRoute } from "@hooma/contracts/geolocation";
import type { PublicRideMapLocation } from "@hooma/contracts/rides";
import { DeferredOsmRasterMap, type JourneyPoint } from "../maps/DeferredOsmRasterMap";

export interface RideOfferLocationMapProps {
  readonly label: string;
  readonly location: PublicRideMapLocation | null;
  readonly fallbackUrl: string;
  /** The start and stops, for a viewer who may see them. */
  readonly points?: readonly JourneyPoint[];
  /** A calculated route to draw. It ends at the destination. */
  readonly routeGeometry?: DrivingRoute["geometry"] | undefined;
}

export function RideOfferLocationMap({
  label,
  location,
  fallbackUrl,
  points,
  routeGeometry,
}: RideOfferLocationMapProps) {
  const fallback = (
    <img
      className="ride-map__image"
      src={fallbackUrl}
      alt={`Public Ride map preview for ${label}`}
    />
  );

  const end = routeGeometry?.coordinates.at(-1);
  const center = hasValidCoordinates(location)
    ? location
    : end
      ? { longitude: end[0], latitude: end[1] }
      : null;
  if (!center) return fallback;

  return (
    <DeferredOsmRasterMap
      latitude={center.latitude}
      longitude={center.longitude}
      label={label}
      {...(routeGeometry ? { routeGeometry } : {})}
      failureFallback={fallback}
      journeyPoints={points}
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
