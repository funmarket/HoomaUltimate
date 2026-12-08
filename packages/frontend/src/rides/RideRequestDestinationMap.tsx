import { useState } from "react";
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
}: {
  readonly location: PublicRideMapLocation | null | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!location || !isGeographicCoordinates(location)) return null;
  return (
    <figure className={`ride-request-map${expanded ? "" : " ride-request-map--compact"}`}>
      {/* The shared map does not resize with its container, so a size change remounts it. */}
      <DeferredOsmRasterMap
        key={expanded ? "expanded" : "compact"}
        latitude={location.latitude}
        longitude={location.longitude}
        label={`Destination: ${location.label}`}
        failureFallback={<p className="osm-map-message">Destination map unavailable.</p>}
      />
      <button
        type="button"
        className="ride-button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        {expanded ? "Collapse map" : "View map"}
      </button>
    </figure>
  );
}
