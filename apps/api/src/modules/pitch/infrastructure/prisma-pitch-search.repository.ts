import type {
  PitchAvailabilitySearchQuery,
  PitchRateRule,
  PitchResourceScheduleEntry,
} from "@hooma/contracts/pitch";
import { pitchRentalCurrencySchema } from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import { pitchDirectorySource } from "@hooma/domain/pitch";
import type {
  PitchSearchBlock,
  PitchSearchCandidate,
  PitchSearchBooking,
  PitchSearchRepository,
  PitchSearchSnapshot,
  PitchSearchSchedule,
} from "../application/pitch-search.repository.js";

const candidateSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
  id: true,
  name: true,
  format: true,
  surfaceType: true,
  environment: true,
  floodlit: true,
  slotDurationMinutes: true,
  baseRateMinor: true,
  currency: true,
  pitchCapability: {
    select: {
      place: {
        select: {
          id: true,
          slug: true,
          name: true,
          address: true,
          countryCode: true,
          city: true,
          houma: true,
          timezone: true,
          latitude: true,
          longitude: true,
          submissionOrigin: true,
          ownerships: {
            where: { revokedAt: null },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  },
});

function locationBounds(query: PitchAvailabilitySearchQuery): Prisma.PlaceWhereInput {
  if (query.lat === undefined || query.lng === undefined || query.radiusKm === undefined) return {};
  const latDelta = query.radiusKm / 110.574;
  const latitude = {
    gte: Math.max(-90, query.lat - latDelta),
    lte: Math.min(90, query.lat + latDelta),
  };
  const cosine = Math.max(0.01, Math.cos((query.lat * Math.PI) / 180));
  const longitudeDelta = Math.min(180, query.radiusKm / (111.32 * cosine));
  const west = query.lng - longitudeDelta;
  const east = query.lng + longitudeDelta;
  if (west < -180) {
    return {
      latitude,
      OR: [{ longitude: { gte: west + 360 } }, { longitude: { lte: east } }],
    };
  }
  if (east > 180) {
    return {
      latitude,
      OR: [{ longitude: { gte: west } }, { longitude: { lte: east - 360 } }],
    };
  }
  return { latitude, longitude: { gte: west, lte: east } };
}

function directorySourceWhere(
  source: NonNullable<PitchAvailabilitySearchQuery["source"]>,
): Prisma.PlaceWhereInput {
  if (source === "OWNER") {
    return {
      OR: [
        { ownerships: { some: { revokedAt: null } } },
        {
          submissionOrigin: "OWNER",
          ownerships: { none: { revokedAt: null } },
        },
      ],
    };
  }
  return {
    submissionOrigin: "FANHUB",
    ownerships: { none: { revokedAt: null } },
  };
}

export class PrismaPitchSearchRepository implements PitchSearchRepository {
  constructor(private readonly db: PrismaClient) {}

  withReadSnapshot<T>(read: (repository: PitchSearchSnapshot) => Promise<T>): Promise<T> {
    return this.db.$transaction((tx) => read(new PrismaPitchSearchSnapshot(tx)), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }
}

class PrismaPitchSearchSnapshot implements PitchSearchSnapshot {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async listCandidates(query: PitchAvailabilitySearchQuery) {
    const placeWhere: Prisma.PlaceWhereInput = {
      ...(query.placeId ? { id: query.placeId } : {}),
      moderationStatus: "APPROVED",
      archivedAt: null,
      timezone: { not: null },
      ...(query.city ? { city: { contains: query.city, mode: "insensitive" } } : {}),
      ...(query.houma ? { houma: { contains: query.houma, mode: "insensitive" } } : {}),
      AND: [
        ...(query.source === undefined ? [] : [directorySourceWhere(query.source)]),
        ...(query.q
          ? [
              {
                OR: ["name", "address", "city", "houma"].map((field) => ({
                  [field]: { contains: query.q, mode: "insensitive" },
                })) as Prisma.PlaceWhereInput[],
              },
            ]
          : []),
        locationBounds(query),
      ],
    };
    const where: Prisma.PitchResourceWhereInput = {
      archivedAt: null,
      pitchCapability: {
        kind: "PITCH",
        status: "APPROVED",
        place: placeWhere,
      },
      ...(query.format ? { format: query.format } : {}),
      ...(query.surfaceType ? { surfaceType: query.surfaceType } : {}),
      ...(query.environment ? { environment: query.environment } : {}),
      ...(query.resourceId
        ? { id: query.resourceId }
        : query.cursor
          ? { id: { gt: query.cursor } }
          : {}),
    };
    const rows = await this.db.pitchResource.findMany({
      where,
      select: candidateSelect,
      orderBy: [{ id: "asc" }],
      take: query.limit + 1,
    });
    const hasMore = rows.length > query.limit;
    const selected = rows.slice(0, query.limit);
    const items: PitchSearchCandidate[] = selected.flatMap((row) => {
      const place = row.pitchCapability.place;
      if (!place.timezone) return [];
      const hasActiveVerifiedOwnership = place.ownerships.length > 0;
      const currency = pitchRentalCurrencySchema.safeParse(row.currency);
      return [
        {
          resourceId: row.id,
          resourceName: row.name,
          format: row.format,
          surfaceType: row.surfaceType,
          environment: row.environment,
          floodlit: row.floodlit,
          slotDurationMinutes: row.slotDurationMinutes,
          baseRateMinor: row.baseRateMinor,
          currency: currency.success ? currency.data : null,
          countryCode: place.countryCode,
          timeZone: place.timezone,
          place: {
            id: place.id,
            slug: place.slug,
            name: place.name,
            address: place.address,
            city: place.city,
            houma: place.houma,
            latitude: place.latitude === null ? null : Number(place.latitude),
            longitude: place.longitude === null ? null : Number(place.longitude),
            submissionOrigin: place.submissionOrigin,
            directorySource: pitchDirectorySource(
              place.submissionOrigin,
              hasActiveVerifiedOwnership,
            ),
            hasActiveVerifiedOwnership,
          },
        },
      ];
    });
    return { items, hasMore };
  }

  async listSchedules(
    resourceIds: readonly string[],
    weekday: PitchResourceScheduleEntry["weekday"],
  ): Promise<readonly PitchSearchSchedule[]> {
    if (!resourceIds.length) return [];
    return this.db.pitchResourceSchedule.findMany({
      where: { resourceId: { in: [...resourceIds] }, weekday },
      select: { resourceId: true, weekday: true, startMinute: true, endMinute: true },
      orderBy: [{ resourceId: "asc" }, { startMinute: "asc" }, { id: "asc" }],
    });
  }

  async listActiveBlocks(
    resourceIds: readonly string[],
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchSearchBlock[]> {
    if (!resourceIds.length || endsAt <= startsAt) return [];
    return this.db.pitchScheduleBlock.findMany({
      where: {
        resourceId: { in: [...resourceIds] },
        cancelledAt: null,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: { resourceId: true, startsAt: true, endsAt: true },
      orderBy: [{ resourceId: "asc" }, { startsAt: "asc" }, { id: "asc" }],
    });
  }

  async listActiveBookings(
    resourceIds: readonly string[],
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchSearchBooking[]> {
    if (!resourceIds.length || endsAt <= startsAt) return [];
    return this.db.pitchBooking.findMany({
      where: {
        resourceId: { in: [...resourceIds] },
        status: "ACTIVE",
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: { resourceId: true, startsAt: true, endsAt: true },
      orderBy: [{ resourceId: "asc" }, { startsAt: "asc" }, { id: "asc" }],
    });
  }

  async listRateRules(
    resourceIds: readonly string[],
  ): Promise<readonly (PitchRateRule & { readonly resourceId: string })[]> {
    if (!resourceIds.length) return [];
    return this.db.pitchRateRule.findMany({
      where: { resourceId: { in: [...resourceIds] } },
      select: {
        resourceId: true,
        weekday: true,
        startMinute: true,
        endMinute: true,
        priceMinor: true,
      },
      orderBy: [{ resourceId: "asc" }, { weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
    });
  }
}
