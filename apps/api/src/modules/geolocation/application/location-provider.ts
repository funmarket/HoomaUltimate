import type { GeocodedLocation } from "@hooma/contracts/geolocation";

export type LocationCoordinates = Pick<GeocodedLocation, "latitude" | "longitude">;
export type LocationResult = GeocodedLocation;

export interface LocationLookupOptions {
  /** Preferred display languages, most preferred first. Adds locale only; never changes what is looked up. */
  readonly languages?: readonly string[];
}

export interface LocationProvider {
  searchLocations(
    query: string,
    options?: LocationLookupOptions,
  ): Promise<readonly LocationResult[]>;
  reverseLocation(
    coordinates: LocationCoordinates,
    options?: LocationLookupOptions & { readonly bypassCache?: true },
  ): Promise<LocationResult | null>;
}
