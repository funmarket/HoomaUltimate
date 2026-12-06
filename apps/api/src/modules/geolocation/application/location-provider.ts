import type { GeocodedLocation } from "@hooma/contracts/geolocation";

export type LocationCoordinates = Pick<GeocodedLocation, "latitude" | "longitude">;
export type LocationResult = GeocodedLocation;

export interface LocationProvider {
  searchLocations(query: string): Promise<readonly LocationResult[]>;
  reverseLocation(coordinates: LocationCoordinates): Promise<LocationResult | null>;
}
