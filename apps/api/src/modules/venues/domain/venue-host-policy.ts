import type { VenueHostApproval, VenueListingInput } from "@hooma/contracts/venues";
import { VenueError } from "./venue-error.js";

type HostedListing = { kind: string; placeId: string | null; hostApproval: string | null };

export function needsVenueHost(listing: { kind: string; placeId: string | null }) {
  return listing.kind === "CLASS" && listing.placeId !== null;
}

/** New commitments at someone's Place need its owner's approval to still be in force. */
export function requireVenueHostApproval(listing: HostedListing) {
  if (needsVenueHost(listing) && listing.hostApproval !== "APPROVED")
    throw new VenueError(
      409,
      "VENUE_HOST_APPROVAL_REQUIRED",
      "The Place owner has not approved this class",
    );
}

/** Everything the owner agreed to: what is taught, where, in which space and when. */
function placeUse(listing: VenueListingInput) {
  return JSON.stringify([
    listing.placeId,
    listing.activityId,
    listing.customActivity ?? null,
    listing.resources.map(({ id, name, capacity, exclusive }) => [id, name, capacity, exclusive]),
    listing.options.map(({ id, resourceId, unit, durationMinutes, maxUnits }) => [
      id,
      resourceId,
      unit,
      durationMinutes,
      maxUnits,
    ]),
    listing.schedules.map((row) => [
      row.resourceId,
      row.weekday,
      row.startMinute,
      row.endMinute,
      row.fromDate ?? null,
      row.throughDate ?? null,
    ]),
    ["schedule-type", "class-start-date", "class-start-time"].map(
      (key) => listing.attributes[key] ?? null,
    ),
  ]);
}

/** The approval a class needs after it is created or edited. */
export function nextVenueHostApproval(
  next: VenueListingInput,
  publisherOwnsPlace: boolean,
  previous?: { listing: VenueListingInput; approval: VenueHostApproval | null },
): VenueHostApproval | null {
  if (!needsVenueHost(next)) return null;
  if (publisherOwnsPlace) return "APPROVED";
  if (previous?.approval && placeUse(previous.listing) === placeUse(next)) return previous.approval;
  return "PENDING";
}
