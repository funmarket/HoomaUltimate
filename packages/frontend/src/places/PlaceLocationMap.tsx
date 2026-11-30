import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";

export function hasMapCoordinates(
  place: PublicPlaceSummary,
): place is PublicPlaceSummary & { readonly latitude: number; readonly longitude: number } {
  return (
    place.latitude !== null &&
    place.longitude !== null &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    place.latitude >= -90 &&
    place.latitude <= 90 &&
    place.longitude >= -180 &&
    place.longitude <= 180
  );
}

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
