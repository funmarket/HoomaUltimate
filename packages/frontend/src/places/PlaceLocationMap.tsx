import { useState } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";

import { hasMapCoordinates } from "./place-map-location";

export function PlaceLocationMap({
  place,
  onDemand = false,
}: {
  readonly place: PublicPlaceSummary;
  readonly onDemand?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!hasMapCoordinates(place)) {
    return (
      <section className="osm-map-section" aria-label={`Map of ${place.name}`}>
        <p className="osm-map-message">Location map unavailable until coordinates are added.</p>
      </section>
    );
  }

  const map = (
    <DeferredOsmRasterMap
      latitude={place.latitude}
      longitude={place.longitude}
      label={place.name}
    />
  );
  return onDemand ? (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="hooma-outline-control hooma-action">Show map</summary>
      {expanded ? map : null}
    </details>
  ) : (
    map
  );
}
