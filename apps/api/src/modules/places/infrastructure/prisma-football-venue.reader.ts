import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  CanonicalDestinationReader,
  CanonicalDestinationSummary,
  EligibleFootballVenue,
  FootballVenueReader,
} from "../application/football-venue.reader.js";

type CoordinateRow = { latitude: Prisma.Decimal; longitude: Prisma.Decimal };
type VenueRow = CoordinateRow & { pitch: boolean; stadium: boolean };
type DestinationRow = CoordinateRow &
  Pick<CanonicalDestinationSummary, "placeId" | "name" | "city">;

const catalogueQuality = Prisma.sql`
  place."moderationStatus" = 'APPROVED' AND place."archivedAt" IS NULL
  AND place."latitude" BETWEEN -90 AND 90
  AND place."longitude" BETWEEN -180 AND 180
`;

function approvedCapability(kind: "PITCH" | "STADIUM") {
  const kindPredicate =
    kind === "PITCH"
      ? Prisma.sql`capability."kind" = 'PITCH'`
      : Prisma.sql`capability."kind" = 'STADIUM'
          AND capability."reviewedAt" IS NOT NULL
          AND capability."reviewedByUserId" IS NOT NULL`;
  return Prisma.sql`
    EXISTS (
      SELECT 1 FROM "PlaceCapability" capability
      WHERE capability."placeId" = place."id"
        AND capability."status" = 'APPROVED' AND ${kindPredicate}
    )
  `;
}

export class PrismaFootballVenueReader implements FootballVenueReader, CanonicalDestinationReader {
  constructor(private readonly database: Pick<PrismaClient, "$queryRaw">) {}

  async getEligible(placeId: string): Promise<EligibleFootballVenue | null> {
    const [venue] = await this.database.$queryRaw<VenueRow[]>(Prisma.sql`
      SELECT place."latitude", place."longitude",
        ${approvedCapability("PITCH")} AS pitch, ${approvedCapability("STADIUM")} AS stadium
      FROM "Place" place
      WHERE place."id" = ${placeId} AND ${catalogueQuality}
    `);
    if (!venue || (!venue.pitch && !venue.stadium)) return null;
    return { placeId, ...withNumericCoordinates(venue) };
  }

  async listDestinations(input: Parameters<CanonicalDestinationReader["listDestinations"]>[0]) {
    const query = input.query?.toLowerCase();
    const rows = await this.database.$queryRaw<DestinationRow[]>(Prisma.sql`
      SELECT place."id" AS "placeId", place."name", place."city", place."latitude", place."longitude"
      FROM "Place" place
      WHERE ${catalogueQuality}
      ${input.footballOnly ? Prisma.sql`AND (${approvedCapability("PITCH")} OR ${approvedCapability("STADIUM")})` : Prisma.empty}
      ${
        query
          ? Prisma.sql`AND (strpos(lower(place."name"), ${query}) > 0
        OR strpos(lower(place."city"), ${query}) > 0
        OR strpos(lower(place."houma"), ${query}) > 0)`
          : Prisma.empty
      }
      ${input.afterId ? Prisma.sql`AND place."id" > ${input.afterId}` : Prisma.empty}
      ORDER BY place."id" ASC LIMIT ${input.take}
    `);
    return rows.map(withNumericCoordinates);
  }
}

function withNumericCoordinates<T extends CoordinateRow>(row: T) {
  return { ...row, latitude: row.latitude.toNumber(), longitude: row.longitude.toNumber() };
}

/** Acquire Place and classification facts in the caller's write transaction. */
export async function lockCanonicalDestination(
  tx: Prisma.TransactionClient,
  placeId: string,
  footballOnly: boolean,
) {
  const [row] = await tx.$queryRaw<
    {
      moderationStatus: "PENDING" | "APPROVED" | "REJECTED";
      archived: boolean;
      latitude: Prisma.Decimal | null;
      longitude: Prisma.Decimal | null;
    }[]
  >`
    SELECT "moderationStatus", ("archivedAt" IS NOT NULL) AS archived, "latitude", "longitude"
    FROM "Place" WHERE id = ${placeId} FOR SHARE
  `;
  if (!row) return { place: null, footballVenue: null };
  const place = {
    ...row,
    placeId,
    latitude: row.latitude?.toNumber() ?? null,
    longitude: row.longitude?.toNumber() ?? null,
  };
  if (!footballOnly || place.archived || place.moderationStatus !== "APPROVED") {
    return { place, footballVenue: null };
  }
  await tx.$queryRaw`
    SELECT id FROM "PlaceCapability"
    WHERE "placeId" = ${placeId} AND "kind" IN ('PITCH', 'STADIUM')
    ORDER BY id FOR SHARE
  `;
  return { place, footballVenue: await new PrismaFootballVenueReader(tx).getEligible(placeId) };
}
