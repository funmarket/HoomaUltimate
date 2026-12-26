import { useState } from "react";
import type { DrivingRoute } from "@hooma/contracts/geolocation";
import type { PublicRideMapLocation } from "@hooma/contracts/rides";
import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";

/**
 * The published Request's destination map: a compact preview with a View map action that expands
 * it. It renders only the server-authorized public destination point through the shared Global
 * Maps viewer, so it never carries a private pickup, and it draws nothing without a valid point.
 */
export function RideRequestDestinationMap({
  location,
  routeGeometry,
}: {
  readonly location: PublicRideMapLocation | null | undefined;
  /** A calculated route to draw; the map opens up for it. */
  readonly routeGeometry?: DrivingRoute["geometry"] | undefined;
}) {
  const [chosen, setExpanded] = useState(false);
  const expanded = chosen || Boolean(routeGeometry);
  if (!location || !isGeographicCoordinates(location)) return null;
  return (
    <figure className={`ride-map${expanded ? "" : " ride-map--compact"}`}>
      {/* The shared map does not resize with its container, so a size change remounts it. */}
      <DeferredOsmRasterMap
        key={expanded ? "expanded" : "compact"}
        latitude={location.latitude}
        longitude={location.longitude}
        label={`Destination: ${location.label}`}
        {...(routeGeometry ? { routeGeometry } : {})}
        failureFallback={<p className="osm-map-message">Destination map unavailable.</p>}
      />
      {routeGeometry ? null : (
        <button
          type="button"
          className="ride-button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Collapse map" : "View map"}
        </button>
      )}
    </figure>
  );
}
