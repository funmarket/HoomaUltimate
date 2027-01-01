import type { Prisma as PrismaTypes } from "@hooma/database";
import { Prisma } from "@hooma/database";
import type { VenueListingInput } from "@hooma/contracts/venues";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import { VenueError } from "../domain/venue-error.js";
import {
  normalizeVenueResourceName,
  validateVenueListing,
} from "../domain/venue-listing-policy.js";
import {
  managedVenueWhere,
  projectVenueListings,
  venueListingWrite,
} from "./venue-listings.persistence.js";

export async function lockVenueWriting(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  listingId: string,
  targetPlaceId?: string | null,
) {
  const original = await tx.venueListing.findUnique({
    where: { id: listingId },
    select: { placeId: true },
  });
  if (!original) throw new VenueError(404, "VENUE_NOT_FOUND", "Venue listing not found");

  const placeIds = [
    ...new Set([original.placeId, targetPlaceId].filter((id): id is string => Boolean(id))),
  ].sort();
  for (const placeId of placeIds) await places.lock(tx, placeId);
  await tx.$queryRaw(
    Prisma.sql`SELECT "id" FROM "VenueListing" WHERE "id" = ${listingId} FOR UPDATE`,
  );
  const locked = await tx.venueListing.findUniqueOrThrow({ where: { id: listingId } });
  if (locked.placeId !== original.placeId) {
    throw new VenueError(
      409,
      "VENUE_LISTING_CHANGED",
      "Listing location changed. Reload and try again",
    );
  }
  return locked;
}

async function ensurePublication(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  input: VenueListingInput,
  userId: string,
  editing?: string,
) {
  validateVenueListing(input);
  if (input.placeId === null) return;
  const eligible = await places.list(tx, {
    id: input.placeId,
    AND: [places.eligibleWhere(input.kind === "CLASS" ? undefined : userId)],
  });
  if (!eligible.length) {
    throw new VenueError(
      403,
      "VENUE_PLACE_NOT_ELIGIBLE",
      "This Place is unavailable for the selected listing type",
    );
  }
  // The Place lock serializes allocation and reuse across listings.
  const peers = await tx.venueListing.findMany({
    where: { placeId: input.placeId, ...(editing ? { id: { not: editing } } : {}) },
    select: { details: true },
  });
  for (const peer of peers) {
    const { resources } = peer.details as unknown as Pick<VenueListingInput, "resources">;
    for (const item of input.resources) {
      for (const existing of resources) {
        if (existing.id === item.id) {
          if (existing.capacity !== item.capacity || existing.exclusive !== item.exclusive)
            throw new VenueError(
              409,
              "VENUE_RESOURCE_CHANGED",
              "Shared resource capacity and access must agree",
            );
        } else if (
          normalizeVenueResourceName(existing.name) === normalizeVenueResourceName(item.name)
        ) {
          throw new VenueError(409, "VENUE_RESOURCE_EXISTS", "Select the existing resource");
        }
      }
    }
  }
}

export async function createVenueListing(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  input: VenueListingInput,
) {
  if (input.placeId) await places.lock(tx, input.placeId);
  await ensurePublication(tx, places, input, userId);
  const row = await tx.venueListing.create({
    data: { ...venueListingWrite(input), publisherUserId: userId },
  });
  const [listing] = await projectVenueListings(tx, places, [row], false);
  return listing!;
}

export async function editVenueListing(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  listingId: string,
  revision: number,
  input: VenueListingInput,
) {
  const current = await lockVenueWriting(tx, places, listingId, input.placeId);
  const allowed = await tx.venueListing.count({
    where: { id: listingId, AND: [managedVenueWhere(places, userId)] },
  });
  if (!allowed) throw new VenueError(404, "VENUE_NOT_FOUND", "Venue listing not found");
  if (current.revision !== revision)
    throw new VenueError(409, "VENUE_LISTING_CHANGED", "Listing changed. Reload it before saving");
  if (current.kind !== input.kind)
    throw new VenueError(400, "VENUE_INVALID_LISTING", "The listing type cannot change");

  // Let managers close discovery without stranding active bookings or changing their terms.
  const [existing] = await projectVenueListings(tx, places, [current], false);
  const inventory = (listing: VenueListingInput) =>
    JSON.stringify({
      placeId: listing.placeId,
      standaloneLocation: listing.standaloneLocation,
      options: listing.options,
      resources: listing.resources.map(({ id, capacity, exclusive }) => ({
        id,
        capacity,
        exclusive,
      })),
      activityId: listing.activityId,
      schedules: listing.schedules,
      blackoutDates: listing.blackoutDates,
      currency: listing.currency,
      extras: listing.extras,
    });
  if (inventory(existing!) !== inventory(input)) {
    const live = await tx.venueBooking.count({
      where: { listingId, status: { in: ["PENDING", "CONFIRMED"] }, endsAt: { gt: new Date() } },
    });
    if (live)
      throw new VenueError(
        409,
        "VENUE_ACTIVE_BOOKINGS",
        "Future bookings still use the current availability and pricing",
      );
  }
  await ensurePublication(tx, places, input, userId, listingId);
  const row = await tx.venueListing.update({
    where: { id: listingId },
    data: { ...venueListingWrite(input), revision: { increment: 1 } },
  });
  const [listing] = await projectVenueListings(tx, places, [row], false);
  return listing!;
}
