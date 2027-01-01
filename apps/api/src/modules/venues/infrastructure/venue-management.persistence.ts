import type { Prisma as PrismaTypes } from "@hooma/database";
import { Prisma } from "@hooma/database";
import { venueGuestQuestions } from "@hooma/contracts/venues";
import type { VenueKind, VenueListingInput, VenueResource } from "@hooma/contracts/venues";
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

export function eligibleVenuePlace(places: VenuePlacesReader, userId: string, kind: VenueKind) {
  return places.eligibleWhere(kind === "CLASS" ? undefined : userId);
}

async function readPlaceResources(
  tx: PrismaTypes.TransactionClient,
  userId: string,
  placeId: string,
  excludeListing?: string,
) {
  const rows = await tx.venueListing.findMany({
    where: {
      placeId,
      ...(excludeListing ? { id: { not: excludeListing } } : {}),
      // An unsubmitted/private draft is not a shared physical resource. Keep published
      // resources, the current publisher's drafts, and resources with booking history.
      OR: [{ published: true }, { publisherUserId: userId }, { bookings: { some: {} } }],
    },
    select: { details: true },
    orderBy: { id: "asc" },
  });
  const resources = new Map<string, VenueResource>();
  for (const row of rows) {
    for (const resource of (row.details as unknown as Pick<VenueListingInput, "resources">)
      .resources) {
      if (!resources.has(resource.id)) resources.set(resource.id, resource);
    }
  }
  return [...resources.values()];
}

export async function listPlaceResources(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  placeId: string,
  kind: VenueKind,
  editingListingId?: string,
) {
  const eligible = await places.list(tx, {
    id: placeId,
    OR: [
      eligibleVenuePlace(places, userId, kind),
      ...(editingListingId ? [places.draftWhere(userId)] : []),
    ],
  });
  if (!eligible.length)
    throw new VenueError(
      403,
      "VENUE_PLACE_NOT_ELIGIBLE",
      "This Place is unavailable for the selected listing type",
    );
  // Only an authorized edit may exclude its own listing from the shared-resource pool.
  if (editingListingId) {
    const managed = await tx.venueListing.count({
      where: { id: editingListingId, kind, AND: [managedVenueWhere(places, userId)] },
    });
    if (!managed) throw new VenueError(404, "VENUE_NOT_FOUND", "Venue listing not found");
  }
  return { resources: await readPlaceResources(tx, userId, placeId, editingListingId) };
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
    OR: [
      eligibleVenuePlace(places, userId, input.kind),
      ...(!input.published ? [places.draftWhere(userId)] : []),
    ],
  });
  if (!eligible.length) {
    throw new VenueError(
      403,
      "VENUE_PLACE_NOT_ELIGIBLE",
      "This Place is unavailable for the selected listing type",
    );
  }
  if (input.published && !(await places.publicationGalleryReady(tx, input.placeId))) {
    throw new VenueError(
      400,
      "VENUE_GALLERY_INCOMPLETE",
      "Complete the venue gallery with at least three photos before publishing",
    );
  }
  // The Place lock serializes allocation and reuse across listings.
  const resources = await readPlaceResources(tx, userId, input.placeId, editing);
  for (const item of input.resources) {
    for (const existing of resources) {
      if (existing.id === item.id) {
        if (
          existing.capacity !== item.capacity ||
          existing.exclusive !== item.exclusive ||
          existing.name !== item.name
        )
          throw new VenueError(
            409,
            "VENUE_RESOURCE_CHANGED",
            "Select the existing resource to use its current settings",
          );
      } else if (
        normalizeVenueResourceName(existing.name) === normalizeVenueResourceName(item.name)
      ) {
        throw new VenueError(409, "VENUE_RESOURCE_EXISTS", "Select the existing resource");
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
  const [listing] = await projectVenueListings(tx, places, [row], false, userId);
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
  const [existing] = await projectVenueListings(tx, places, [current], false, userId);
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
      accessTerms: [
        "bundle-size",
        "bundle-discount",
        "access-window",
        "access-from",
        "access-until",
      ].map((key) => listing.attributes[key] ?? null),
      guestQuestions: venueGuestQuestions(listing, []),
      safety: listing.safety,
      schedules: listing.schedules,
      blackoutDates: listing.blackoutDates,
      currency: listing.currency,
      extras: listing.extras,
    });
  if (inventory(existing!) !== inventory(input)) {
    const live = await tx.venueBooking.count({
      where: { listingId, status: { in: ["PENDING", "CONFIRMED"] }, endsAt: { gt: new Date() } },
    });
    const packs = await tx.venueBooking.findMany({
      where: {
        listingId,
        status: "CONFIRMED",
        creditSourceId: null,
        details: { path: ["credit", "kind"], equals: "CLASS_PACK" },
      },
      select: {
        details: true,
        _count: {
          select: {
            creditBookings: {
              where: { status: { in: ["PENDING", "CONFIRMED"] } },
            },
          },
        },
      },
    });
    const unspent = packs.some(({ details, _count }) => {
      const limit = (details as { credit?: { limit?: number } } | null)?.credit?.limit ?? 0;
      return limit > 1 + _count.creditBookings;
    });
    if (live || unspent)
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
  const [listing] = await projectVenueListings(tx, places, [row], false, userId);
  return listing!;
}
