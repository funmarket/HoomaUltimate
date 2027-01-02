import type { Prisma as PrismaTypes } from "@hooma/database";
import { Prisma } from "@hooma/database";
import type {
  VenueKind,
  VenueListing,
  VenueListingInput,
  VenuePlaceResourcesResult,
  VenueResource,
} from "@hooma/contracts/venues";
import type { VenueBookingNotificationWriter } from "../../notifications/boundary/venue-booking-notifications.js";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import { VenueError } from "../domain/venue-error.js";
import { needsVenueHost, nextVenueHostApproval } from "../domain/venue-host-policy.js";
import {
  normalizeVenueResourceName,
  validateVenueListing,
} from "../domain/venue-listing-policy.js";
import { lockVenueMember } from "./venue-booking-holds.persistence.js";
import { requireHonouredCommitments } from "./venue-commitments.persistence.js";
import {
  managedVenueWhere,
  projectVenueListings,
  venueListingWrite,
  type VenueListingRow,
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

/** Rentals and gyms belong to the Place owner; a class needs a Place whose owner can approve it. */
export function eligibleVenuePlace(places: VenuePlacesReader, userId: string, kind: VenueKind) {
  return places.eligibleWhere(kind === "CLASS" ? true : userId);
}

type PlaceListing = Pick<VenueListingRow, "id" | "revision" | "details">;
type StoredDetails = Pick<VenueListingInput, "resources" | "options">;

function readPlaceListings(
  tx: PrismaTypes.TransactionClient,
  placeId: string,
  userId?: string,
  excludeListing?: string,
): Promise<PlaceListing[]> {
  return tx.venueListing.findMany({
    where: {
      placeId,
      ...(excludeListing ? { id: { not: excludeListing } } : {}),
      // Private drafts and classes the owner has not approved do not define the Place's spaces.
      // Live listings, the current publisher's own, and any with booking history do.
      OR: [
        { published: true, kind: { not: "CLASS" } },
        { published: true, hostApproval: "APPROVED" },
        ...(userId ? [{ publisherUserId: userId }] : []),
        { bookings: { some: {} } },
      ],
    },
    select: { id: true, revision: true, details: true },
    orderBy: { id: "asc" },
  });
}

function sharedResources(rows: PlaceListing[]) {
  const resources = new Map<string, VenueResource>();
  for (const row of rows) {
    for (const resource of (row.details as unknown as StoredDetails).resources) {
      if (!resources.has(resource.id)) resources.set(resource.id, resource);
    }
  }
  return resources;
}

async function ownsPlace(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  placeId: string,
) {
  return (await places.activeOwnerIds(tx, placeId)).includes(userId);
}

export async function listPlaceResources(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  userId: string,
  placeId: string,
  kind: VenueKind,
  editingListingId?: string,
): Promise<VenuePlaceResourcesResult> {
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
  const rows = await readPlaceListings(tx, placeId, userId, editingListingId);
  return {
    resources: [...sharedResources(rows).values()],
    canEdit: await ownsPlace(tx, places, userId, placeId),
  };
}

function sameResource(a: VenueResource, b: VenueResource) {
  return a.capacity === b.capacity && a.exclusive === b.exclusive && a.name === b.name;
}

/** Applies the owner's new name or size for a shared space to the Place's other listings. */
async function updateSharedResources(
  tx: PrismaTypes.TransactionClient,
  rows: PlaceListing[],
  changed: Map<string, VenueResource>,
) {
  for (const row of rows) {
    const details = row.details as unknown as StoredDetails;
    if (!details.resources.some(({ id }) => changed.has(id))) continue;
    if (
      details.options.some(
        ({ resourceId, maxQuantity }) =>
          maxQuantity > (changed.get(resourceId)?.capacity ?? Infinity),
      )
    )
      throw new VenueError(
        409,
        "VENUE_RESOURCE_IN_USE",
        "Another listing at this Place sells more places than the new size allows",
      );
    await tx.venueListing.update({
      where: { id: row.id, revision: row.revision },
      data: {
        details: {
          ...(row.details as PrismaTypes.JsonObject),
          resources: details.resources.map((resource) => ({
            ...(changed.get(resource.id) ?? resource),
          })),
        },
        revision: { increment: 1 },
      },
    });
  }
}

/** The caller holds the Place lock, which serializes allocation and reuse across listings. */
export async function ensurePlaceResources(
  tx: PrismaTypes.TransactionClient,
  placeId: string,
  resources: VenueResource[],
  listingId?: string,
  editor?: { userId: string; ownsPlace: boolean },
) {
  const rows = await readPlaceListings(tx, placeId, editor?.userId, listingId);
  const existing = sharedResources(rows);
  const changed = new Map<string, VenueResource>();
  for (const item of resources) {
    const shared = existing.get(item.id);
    if (shared && !sameResource(shared, item)) {
      if (!editor?.ownsPlace)
        throw new VenueError(
          409,
          "VENUE_RESOURCE_CHANGED",
          "Select the existing resource to use its current settings",
        );
      changed.set(item.id, item);
    }
    const name = normalizeVenueResourceName(item.name);
    if (
      [...existing.values()].some(
        (other) => other.id !== item.id && normalizeVenueResourceName(other.name) === name,
      )
    )
      throw new VenueError(409, "VENUE_RESOURCE_EXISTS", "Select the existing resource");
  }
  if (changed.size) await updateSharedResources(tx, rows, changed);
}

/** Validates the listing and reports whether its publisher owns the Place it uses. */
async function ensurePublication(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  input: VenueListingInput,
  userId: string,
  editing?: string,
): Promise<boolean> {
  validateVenueListing(input);
  if (input.placeId === null) return false;
  if (!input.published) await places.initializeDraftTimezone(tx, input.placeId, userId);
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
  const owner = await ownsPlace(tx, places, userId, input.placeId);
  await ensurePlaceResources(tx, input.placeId, input.resources, editing, {
    userId,
    ownsPlace: owner,
  });
  return owner;
}

function hostFields(approval: ReturnType<typeof nextVenueHostApproval>, userId: string, now: Date) {
  const decided = approval === "APPROVED";
  return {
    hostApproval: approval,
    hostDecidedByUserId: decided ? userId : null,
    hostDecidedAt: decided ? now : null,
  };
}

async function askHost(
  tx: PrismaTypes.TransactionClient,
  notify: VenueBookingNotificationWriter,
  places: VenuePlacesReader,
  row: VenueListingRow,
  previous?: VenueListingRow,
) {
  const waiting = (listing?: VenueListingRow) =>
    Boolean(listing?.published && listing.hostApproval === "PENDING");
  if (!row.placeId || !waiting(row)) return;
  if (waiting(previous) && previous?.placeId === row.placeId) return;
  for (const recipientUserId of await places.activeOwnerIds(tx, row.placeId)) {
    await notify(tx, {
      recipientUserId,
      actorUserId: row.publisherUserId,
      listingId: row.id,
      revision: row.revision,
      type: "VENUE_HOST_REQUESTED",
    });
  }
}

export async function createVenueListing(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  notify: VenueBookingNotificationWriter,
  userId: string,
  input: VenueListingInput,
  now: Date,
  creationKey?: string,
) {
  if (creationKey) {
    await lockVenueMember(tx, userId);
    const created = await tx.venueListing.findUnique({
      where: { publisherUserId_creationKey: { publisherUserId: userId, creationKey } },
    });
    // The first submit succeeded but its answer was lost: save what the member sent now onto it.
    if (created)
      return editVenueListing(tx, places, notify, userId, created.id, created.revision, input, now);
  }
  if (input.placeId) await places.lock(tx, input.placeId);
  const owner = await ensurePublication(tx, places, input, userId);
  const row = await tx.venueListing.create({
    data: {
      ...venueListingWrite(input),
      ...hostFields(nextVenueHostApproval(input, owner), userId, now),
      publisherUserId: userId,
      creationKey: creationKey ?? null,
    },
  });
  await askHost(tx, notify, places, row);
  const [listing] = await projectVenueListings(tx, places, [row], false, userId);
  return listing!;
}

export async function editVenueListing(
  tx: PrismaTypes.TransactionClient,
  places: VenuePlacesReader,
  notify: VenueBookingNotificationWriter,
  userId: string,
  listingId: string,
  revision: number,
  input: VenueListingInput,
  now: Date,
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

  const [existing] = await projectVenueListings(tx, places, [current], false, userId);
  const owner = await ensurePublication(tx, places, input, userId, listingId);
  const next: VenueListing = {
    ...existing!,
    ...input,
    timezone:
      input.placeId === current.placeId
        ? (input.standaloneLocation?.timezone ?? existing!.timezone)
        : null,
  };
  await requireHonouredCommitments(tx, existing!, next, now);
  // A class its owner runs at their own Place needs no one else's approval, also after an edit by
  // its publisher; the previous decision stands while the use of the Place is unchanged.
  const approval = nextVenueHostApproval(input, owner, {
    listing: existing!,
    approval: current.hostApproval,
  });
  const unchanged = approval === current.hostApproval && needsVenueHost(input);
  const row = await tx.venueListing.update({
    where: { id: listingId },
    data: {
      ...venueListingWrite(input),
      ...(unchanged ? {} : hostFields(approval, userId, now)),
      revision: { increment: 1 },
    },
  });
  await askHost(tx, notify, places, row, current);
  const [listing] = await projectVenueListings(tx, places, [row], false, userId);
  return listing!;
}
