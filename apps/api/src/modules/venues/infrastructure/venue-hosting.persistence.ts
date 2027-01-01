import type { Prisma } from "@hooma/database";
import type {
  VenueHostDecision,
  VenueHostRequest,
  VenueHostRequestsResult,
} from "@hooma/contracts/venues";
import type { VenueBookingNotificationWriter } from "../../notifications/boundary/venue-booking-notifications.js";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import { VenueError } from "../domain/venue-error.js";
import {
  projectVenueListings,
  venuePageSize,
  type VenueListingRow,
} from "./venue-listings.persistence.js";
import { ensurePlaceResources, lockVenueWriting } from "./venue-management.persistence.js";

export type VenueHostRequestRow = Omit<VenueHostRequest, "publisher"> & { publisherUserId: string };

/** Classes other members hold, or ask to hold, at a Place this user verifiably owns. */
function hostedWhere(places: VenuePlacesReader, userId: string): Prisma.VenueListingWhereInput {
  return {
    kind: "CLASS",
    published: true,
    publisherUserId: { not: userId },
    place: { is: places.eligibleWhere(userId) },
  };
}

async function project(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  rows: VenueListingRow[],
): Promise<VenueHostRequestRow[]> {
  const listings = await projectVenueListings(tx, places, rows, true);
  return listings.map((listing, index) => ({
    listing,
    publisherUserId: rows[index]!.publisherUserId,
  }));
}

export async function listVenueHostRequests(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  after?: string,
): Promise<{ requests: VenueHostRequestRow[] } & Pick<VenueHostRequestsResult, "nextCursor">> {
  const rows = await tx.venueListing.findMany({
    where: hostedWhere(places, userId),
    // The enum's order puts undecided requests first.
    orderBy: [{ hostApproval: "asc" }, { id: "asc" }],
    take: venuePageSize + 1,
    ...(after ? { cursor: { id: after }, skip: 1 } : {}),
  });
  const page = rows.slice(0, venuePageSize);
  return {
    requests: await project(tx, places, page),
    nextCursor: rows.length > venuePageSize ? page.at(-1)!.id : null,
  };
}

export async function getVenueHostRequest(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  listingId: string,
) {
  const row = await tx.venueListing.findFirst({
    where: { id: listingId, AND: [hostedWhere(places, userId)] },
  });
  if (!row) throw new VenueError(404, "VENUE_NOT_FOUND", "Venue listing not found");
  const [request] = await project(tx, places, [row]);
  return request!;
}

export async function decideVenueHostRequest(
  tx: Prisma.TransactionClient,
  notify: VenueBookingNotificationWriter,
  places: VenuePlacesReader,
  userId: string,
  listingId: string,
  input: VenueHostDecision,
  now: Date,
) {
  const row = await lockVenueWriting(tx, places, listingId);
  const request = await getVenueHostRequest(tx, places, userId, listingId);
  if (row.revision !== input.revision)
    throw new VenueError(409, "VENUE_LISTING_CHANGED", "Listing changed. Reload it before saving");
  if (row.hostApproval === input.status) return request;
  // Approval makes the class's spaces part of the Place, so they must match what is already there.
  if (input.status === "APPROVED")
    await ensurePlaceResources(tx, row.placeId!, request.listing.resources, listingId);
  const decided = await tx.venueListing.update({
    where: { id: listingId },
    data: {
      hostApproval: input.status,
      hostDecidedByUserId: userId,
      hostDecidedAt: now,
      revision: { increment: 1 },
    },
  });
  await notify(tx, {
    recipientUserId: decided.publisherUserId,
    actorUserId: userId,
    listingId,
    revision: decided.revision,
    type: "VENUE_HOST_DECIDED",
  });
  const [updated] = await project(tx, places, [decided]);
  return updated!;
}
