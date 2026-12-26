import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { emptyDestination, type DestinationFormState } from "../ride-view-model";

/** A destination carried by a link: a HOOMA place by its id, or an address with its point if it has one. */
export function destinationQuery(destination: DestinationFormState): URLSearchParams {
  if (destination.type === "PLACE") return new URLSearchParams({ toPlace: destination.placeId });
  const label = destination.customDestinationLabel.trim();
  const point = destination.customDestinationLocation;
  return new URLSearchParams({
    ...(label ? { to: label } : {}),
    ...(label && point ? { toPoint: `${point.latitude},${point.longitude}` } : {}),
  });
}

/** The destination a link carries, or null. A malformed point leaves the address without one. */
export function destinationFromQuery(query: URLSearchParams): DestinationFormState | null {
  const placeId = query.get("toPlace")?.trim();
  if (placeId) return { ...emptyDestination, type: "PLACE", placeId };
  const label = query.get("to")?.trim().slice(0, 160);
  if (!label) return null;
  const parts = (query.get("toPoint") ?? "").split(",");
  const point = { latitude: Number(parts[0] || NaN), longitude: Number(parts[1] || NaN) };
  return {
    ...emptyDestination,
    customDestinationLabel: label,
    customDestinationLocation: parts.length === 2 && isGeographicCoordinates(point) ? point : null,
  };
}
