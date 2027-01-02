import { resolveCountryTimeZone } from "@hooma/contracts/time/iana-time-zone";
import { Prisma } from "@hooma/database";
import type { VenuePlace } from "@hooma/contracts/venues";
import {
  canonicalPlaceSelect,
  canonicalPlaceSummary,
} from "../boundary/canonical-place.persistence.js";
import type { VenuePlacesReader } from "../boundary/venue-places.reader.js";

const venuePlaceSelect = {
  ...canonicalPlaceSelect,
  images: {
    select: { id: true, placeId: true, imageUrl: true, sortOrder: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.PlaceSelect;

function venuePlace(row: Prisma.PlaceGetPayload<{ select: typeof venuePlaceSelect }>): VenuePlace {
  const {
    id,
    name,
    address,
    city,
    countryCode,
    timezone,
    latitude,
    longitude,
    imageUrl,
    images,
    phone,
  } = canonicalPlaceSummary(row, row.images);
  return {
    id,
    name,
    address,
    city,
    countryCode,
    timezone,
    latitude,
    longitude,
    imageUrl,
    images,
    phone,
  };
}

export class PrismaVenuePlacesReader implements VenuePlacesReader {
  eligibleWhere(verifiedOwner?: string | true): Prisma.PlaceWhereInput {
    return {
      moderationStatus: "APPROVED",
      archivedAt: null,
      countryCode: { not: null },
      timezone: { not: null },
      ...(verifiedOwner
        ? {
            ownerships: {
              some: {
                revokedAt: null,
                ...(verifiedOwner === true ? {} : { userId: verifiedOwner }),
              },
            },
          }
        : {}),
    };
  }

  /** A submitter may prepare an unpublished listing without becoming an approved owner. */
  draftWhere(submitterId: string): Prisma.PlaceWhereInput {
    return {
      suggestedByUserId: submitterId,
      venueRegistration: true,
      submissionOrigin: "OWNER",
      moderationStatus: { in: ["PENDING", "APPROVED"] },
      archivedAt: null,
      countryCode: { not: null },
      timezone: { not: null },
    };
  }

  async list(tx: Prisma.TransactionClient, where: Prisma.PlaceWhereInput, after?: string) {
    const rows = await tx.place.findMany({
      where: { AND: [where, ...(after ? [{ id: { gt: after } }] : [])] },
      select: venuePlaceSelect,
      orderBy: { id: "asc" },
      take: 31,
    });
    return rows.map(venuePlace);
  }

  async project(tx: Prisma.TransactionClient, ids: string[], draftOwnerId?: string) {
    if (!ids.length) return new Map<string, VenuePlace>();
    const rows = await tx.place.findMany({
      where: {
        id: { in: ids },
        OR: [this.eligibleWhere(), ...(draftOwnerId ? [this.draftWhere(draftOwnerId)] : [])],
      },
      select: venuePlaceSelect,
    });
    return new Map(rows.map((row) => [row.id, venuePlace(row)]));
  }

  async lock(tx: Prisma.TransactionClient, placeId: string) {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Place" WHERE "id" = ${placeId} FOR UPDATE`);
  }

  async initializeDraftTimezone(
    tx: Prisma.TransactionClient,
    placeId: string,
    submitterId: string,
  ) {
    const where = {
      id: placeId,
      suggestedByUserId: submitterId,
      venueRegistration: true,
      submissionOrigin: "OWNER" as const,
      moderationStatus: "PENDING" as const,
      archivedAt: null,
      timezone: null,
    };
    const place = await tx.place.findFirst({ where, select: { countryCode: true } });
    if (!place?.countryCode) return;
    const timezone = resolveCountryTimeZone(place.countryCode);
    if (!timezone) return; // never guess an ambiguous country
    await tx.place.updateMany({
      where: { ...where, countryCode: place.countryCode },
      data: { timezone },
    });
  }

  async publicationGalleryReady(tx: Prisma.TransactionClient, placeId: string) {
    const place = await tx.place.findUnique({
      where: { id: placeId },
      select: { venueRegistration: true, _count: { select: { images: true } } },
    });
    return Boolean(place && (!place.venueRegistration || place._count.images >= 3));
  }

  async activeOwnerIds(tx: Prisma.TransactionClient, placeId: string) {
    const owners = await tx.placeOwnership.findMany({
      where: { placeId, revokedAt: null },
      select: { userId: true },
    });
    return owners.map(({ userId }) => userId);
  }
}
