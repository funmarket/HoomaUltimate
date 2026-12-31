import type { GeographicLocationCandidate } from "@hooma/contracts/geolocation";
import { geographyFromCandidate } from "../maps/venue-geography";

export type VenuePin = { readonly latitude: number; readonly longitude: number };

export type ManualVenue = {
  readonly name: string;
  readonly address: string;
  readonly pin: VenuePin | null;
  readonly city?: string | null;
  readonly countryCode?: string | null;
  /** The pin was placed with no address known, so typing one names that point and keeps it. */
  readonly pinUnnamed?: boolean;
};

/**
 * A confirmed map point (from search or a tap). A non-empty label, from a search result or an
 * approved lookup, fills the address together with the pin; otherwise the typed address is kept.
 */
export function venueAfterPinConfirm(
  current: ManualVenue,
  point: VenuePin,
  label: string,
  candidate?: GeographicLocationCandidate | null,
): ManualVenue {
  const pin = {
    latitude: Math.round(point.latitude * 1e7) / 1e7,
    longitude: Math.round(point.longitude * 1e7) / 1e7,
  };
  const address = label.trim();
  if (address) {
    const geography = geographyFromCandidate(candidate);
    return {
      ...current,
      address,
      pin,
      pinUnnamed: false,
      ...(geography.city || current.city !== undefined
        ? { city: geography.city.slice(0, 100) || null }
        : {}),
      ...(geography.countryCode || current.countryCode !== undefined
        ? { countryCode: geography.countryCode || null }
        : {}),
    };
  }
  // Something typed before the pin was placed describes it; otherwise the point itself is the address.
  if (!current.pin && current.address.trim()) {
    return {
      ...current,
      pin,
      ...(current.city !== undefined ? { city: null } : {}),
      ...(current.countryCode !== undefined ? { countryCode: null } : {}),
    };
  }
  return {
    ...current,
    address: `${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}`,
    pin,
    pinUnnamed: true,
    ...(current.city !== undefined ? { city: null } : {}),
    ...(current.countryCode !== undefined ? { countryCode: null } : {}),
  };
}

/** A manual edit of an existing address drops its pin at once, so the form never saves a stale point. */
export function venueAfterAddressEdit(current: ManualVenue, address: string): ManualVenue {
  if (address.trim() === current.address.trim()) return { ...current, address };
  return {
    ...current,
    address,
    ...(current.pinUnnamed ? {} : { pin: null }),
    ...(current.city !== undefined ? { city: null } : {}),
    ...(current.countryCode !== undefined ? { countryCode: null } : {}),
  };
}
