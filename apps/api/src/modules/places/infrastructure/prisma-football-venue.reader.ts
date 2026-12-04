import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  EligibleFootballVenue,
  FootballVenueReader,
} from "../application/football-venue.reader.js";

type VenueRow = {
  latitude: Prisma.Decimal | null;
  longitude: Prisma.Decimal | null;
  pitch: boolean;
  stadium: boolean;
};

export class PrismaFootballVenueReader implements FootballVenueReader {
  constructor(private readonly database: PrismaClient) {}

  async getEligible(placeId: string): Promise<EligibleFootballVenue | null> {
    // One statement reads Place state and both independent capabilities from the same snapshot.
    const [venue] = await this.database.$queryRaw<VenueRow[]>(Prisma.sql`
      SELECT place."latitude", place."longitude",
        EXISTS (
          SELECT 1 FROM "PlaceCapability" capability
          WHERE capability."placeId" = place."id"
            AND capability."kind" = 'PITCH' AND capability."status" = 'APPROVED'
        ) AS pitch,
        EXISTS (
          SELECT 1 FROM "PlaceCapability" capability
          WHERE capability."placeId" = place."id"
            AND capability."kind" = 'STADIUM' AND capability."status" = 'APPROVED'
            AND capability."reviewedAt" IS NOT NULL AND capability."reviewedByUserId" IS NOT NULL
        ) AS stadium
      FROM "Place" place
      WHERE place."id" = ${placeId}
        AND place."moderationStatus" = 'APPROVED' AND place."archivedAt" IS NULL
    `);
    if (!venue || (!venue.pitch && !venue.stadium)) return null;
    const latitude = venue.latitude?.toNumber();
    const longitude = venue.longitude?.toNumber();
    if (!validCoordinate(latitude, 90) || !validCoordinate(longitude, 180)) return null;
    return { placeId, latitude, longitude, pitch: venue.pitch, stadium: venue.stadium };
  }
}

function validCoordinate(value: number | undefined, bound: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= bound;
}
