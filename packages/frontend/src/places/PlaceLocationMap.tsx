import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";

import { hasMapCoordinates } from "./place-map-location";

export function PlaceLocationMap({ place }: { readonly place: PublicPlaceSummary }) {
  if (!hasMapCoordinates(place)) {
    return (
      <section className="osm-map-section" aria-label={`Map of ${place.name}`}>
        <p className="osm-map-message">Location map unavailable until coordinates are added.</p>
      </section>
    );
  }

  return (
    <DeferredOsmRasterMap
      latitude={place.latitude}
      longitude={place.longitude}
      label={place.name}
    />
  );
}
