import { readVenueGeography } from "../maps/venue-geography";
import {
  tournamentVenueSelectionSchema,
  type TournamentVenue,
  type TournamentVenueSelection,
} from "@hooma/contracts/tournaments";

/** The venue the form holds, or nothing when it is left for later. */
export function readTournamentVenue(data: FormData): TournamentVenueSelection | null {
  const read = (field: string) => String(data.get(field) ?? "").trim();
  const name = read("venueName");
  // A name alone still says where it is.
  const address = read("address") || name;
  const venue = read("placeId")
    ? { kind: "PITCH", placeId: read("placeId") }
    : read("communityId")
      ? { kind: "COMMUNITY", communityId: read("communityId") }
      : {
          kind: "ADDRESS",
          address,
          ...(name && name !== address && { name }),
          ...readVenueGeography(data),
        };
  return tournamentVenueSelectionSchema.safeParse(venue).data ?? null;
}

/** A saved venue as it would be sent again. */
export function venueSelection(
  venue: TournamentVenue | undefined,
  legacyLabel?: string | null,
): TournamentVenueSelection | null {
  switch (venue?.kind) {
    case "PITCH":
      return { kind: "PITCH", placeId: venue.placeId };
    case "COMMUNITY":
      return { kind: "COMMUNITY", communityId: venue.communityId };
    case "ADDRESS":
      return tournamentVenueSelectionSchema.parse(venue);
    default:
      return legacyLabel ? { kind: "ADDRESS", address: legacyLabel } : null;
  }
}
