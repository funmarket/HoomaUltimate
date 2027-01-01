import type { PublicPlaceSummary } from "@hooma/contracts/places";

type PlaceDetailIdentity = Pick<PublicPlaceSummary, "id" | "hasApprovedPitch">;

export function approvedPitchHref(place: PlaceDetailIdentity): string | null {
  return place.hasApprovedPitch ? `/pitch/${encodeURIComponent(place.id)}` : null;
}

/** Keep explicit Watch entry points; resolve unqualified legacy Place links to their actual Pitch. */
export function legacyPitchRedirect(place: PlaceDetailIdentity, search: string): string | null {
  const query = new URLSearchParams(search);
  if (query.get("eventId") || query.get("surface") === "watch") return null;
  const href = approvedPitchHref(place);
  return href ? href + search : null;
}
