export type VenuePin = { readonly latitude: number; readonly longitude: number };

export type ManualVenue = {
  readonly name: string;
  readonly address: string;
  readonly pin: VenuePin | null;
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
): ManualVenue {
  const pin = {
    latitude: Math.round(point.latitude * 1e7) / 1e7,
    longitude: Math.round(point.longitude * 1e7) / 1e7,
  };
  const address = label.trim();
  if (address) return { ...current, address, pin, pinUnnamed: false };
  // Something typed before the pin was placed describes it; otherwise the point itself is the address.
  if (!current.pin && current.address.trim()) return { ...current, pin };
  return {
    ...current,
    address: `${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}`,
    pin,
    pinUnnamed: true,
  };
}

/** A manual edit of an existing address drops its pin at once, so the form never saves a stale point. */
export function venueAfterAddressEdit(current: ManualVenue, address: string): ManualVenue {
  return current.pinUnnamed ? { ...current, address } : { ...current, address, pin: null };
}
