import type { Prisma } from "@hooma/database";
import {
  venueListingInputSchema,
  VENUE_ACTIVITY_CATALOG,
  VENUE_GYM_PROGRAM_IDS,
  type VenueBrowseQuery,
  type VenueListing,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import type { VenuePlacesReader } from "../../places/boundary/venue-places.reader.js";
import { catalogueCategory, catalogueMatches } from "../domain/venue-catalogue.js";
import { VenueError } from "../domain/venue-error.js";

export type VenueListingRow = Prisma.VenueListingGetPayload<Record<string, never>>;
export const venuePageSize = 30;

export function publicVenueWhere(places: VenuePlacesReader): Prisma.VenueListingWhereInput {
  return {
    published: true,
    OR: [
      { kind: "CLASS", placeId: null },
      { kind: "CLASS", hostApproval: "APPROVED", place: { is: places.eligibleWhere(true) } },
      { kind: { in: ["RENTAL", "GYM"] }, place: { is: places.eligibleWhere(true) } },
    ],
  };
}

export function managedVenueWhere(
  places: VenuePlacesReader,
  userId: string,
): Prisma.VenueListingWhereInput {
  return {
    OR: [
      { kind: "CLASS", publisherUserId: userId },
      { published: false, publisherUserId: userId, place: { is: places.draftWhere(userId) } },
      { kind: { in: ["RENTAL", "GYM"] }, place: { is: places.eligibleWhere(userId) } },
    ],
  };
}

export function venueListingWrite(input: VenueListingInput) {
  const { title, placeId, kind, activityId, published, ...details } = input;
  return { title, placeId, kind, activityId, published, details };
}

export async function projectVenueListings(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  rows: VenueListingRow[],
  publicly: boolean,
  draftOwnerId?: string,
): Promise<VenueListing[]> {
  const ids = [...new Set(rows.flatMap(({ placeId }) => (placeId ? [placeId] : [])))];
  const location = await places.project(tx, ids, publicly ? undefined : draftOwnerId);
  return rows.map((row) => {
    const { id, revision, kind, title, placeId, activityId, published, details } = row;
    const listing = venueListingInputSchema.parse({
      ...(details as object),
      kind,
      title,
      placeId,
      activityId,
      published,
    });
    const place = placeId ? (location.get(placeId) ?? null) : null;
    const timezone = place?.timezone ?? listing.standaloneLocation?.timezone;
    if (publicly && !timezone)
      throw new VenueError(404, "VENUE_NOT_FOUND", "Venue listing not found");
    return {
      ...listing,
      id,
      revision,
      place,
      timezone: timezone ?? null,
      hostApproval: row.hostApproval,
      instructions: publicly ? "" : listing.instructions,
    };
  });
}

export async function getVenueListing(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  id: string,
  ownerId?: string,
): Promise<VenueListing> {
  const where = ownerId ? managedVenueWhere(places, ownerId) : publicVenueWhere(places);
  const row = await tx.venueListing.findFirst({ where: { id, AND: [where] } });
  if (!row) throw new VenueError(404, "VENUE_NOT_FOUND", "Venue listing not found");
  const [listing] = await projectVenueListings(tx, places, [row], !ownerId, ownerId);
  return listing!;
}

function activityFilters(ids: readonly string[]): Prisma.VenueListingWhereInput[] {
  return [
    { activityId: { in: [...ids] } },
    ...ids
      .filter((id) => VENUE_GYM_PROGRAM_IDS.has(id))
      .map((id) => ({
        kind: "GYM" as const,
        details: { path: ["attributes", "gym-programs"], array_contains: [id] },
      })),
  ];
}

function browseWhere(query: VenueBrowseQuery): Prisma.VenueListingWhereInput[] {
  const filters: Prisma.VenueListingWhereInput[] = [];
  const { kind, activityId, category, countryCode, city, q, after, localizedMatches } = query;
  if (after) filters.push({ id: { gt: after } });
  if (kind) filters.push({ kind });
  if (activityId) filters.push({ OR: activityFilters([activityId]) });
  if (category)
    filters.push({
      OR: [
        ...activityFilters(catalogueCategory(category)),
        { activityId: "custom", details: { path: ["customCategory"], equals: category } },
      ],
    });
  if (countryCode)
    filters.push({
      OR: [
        { place: { is: { countryCode } } },
        {
          placeId: null,
          details: { path: ["standaloneLocation", "countryCode"], equals: countryCode },
        },
      ],
    });
  if (city)
    filters.push({
      OR: [
        { place: { is: { city: { equals: city, mode: "insensitive" } } } },
        { placeId: null, details: { path: ["standaloneLocation", "city"], equals: city } },
      ],
    });
  if (q)
    filters.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        {
          place: {
            is: {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { city: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
        ...activityFilters([
          ...new Set([
            ...catalogueMatches(q),
            ...(localizedMatches ?? []).filter((id) =>
              VENUE_ACTIVITY_CATALOG.some((item) => item.id === id),
            ),
          ]),
        ]),
        { activityId: "custom", details: { path: ["customActivity"], string_contains: q } },
        { placeId: null, details: { path: ["standaloneLocation", "city"], string_contains: q } },
      ],
    });
  return filters;
}

export async function browseVenueListings(
  tx: Prisma.TransactionClient,
  places: VenuePlacesReader,
  query: VenueBrowseQuery,
  ownerId?: string,
) {
  const scope = ownerId ? managedVenueWhere(places, ownerId) : publicVenueWhere(places);
  const matches = await tx.venueListing.findMany({
    where: { AND: [scope, ...browseWhere(query)] },
    orderBy: { id: "asc" },
    take: venuePageSize + 1,
  });
  const page = matches.slice(0, venuePageSize);
  const listings = await projectVenueListings(tx, places, page, !ownerId, ownerId);
  return { listings, nextCursor: matches.length > venuePageSize ? page.at(-1)!.id : null };
}
