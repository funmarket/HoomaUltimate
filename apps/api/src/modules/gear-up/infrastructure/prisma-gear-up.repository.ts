import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { nearestFirst, type GeographicOrigin } from "@hooma/contracts/geolocation/nearby";
import type {
  GearUpListQueryInput,
  GearUpLocationOptions,
  GearUpLocationQueryInput,
  GearUpReviewQueueItem,
  GearUpShopSuggestionInput,
  GearUpShopSuggestionResult,
  GearUpShopUpdateInput,
  ManagedGearUpShop,
  PublicGearUpShop,
} from "@hooma/contracts/gear-up";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type {
  GearUpModerationDecision,
  GearUpRepository,
} from "../application/gear-up.repository.js";
import {
  canonicalPlaceSelect,
  canonicalPlaceSummary,
  groupCanonicalPlaceImages,
  suggestCanonicalPlace,
} from "../../places/boundary/canonical-place.persistence.js";
import { reviewPendingPlace } from "../../places/boundary/place-moderation.persistence.js";

/** What every public read needs; no applicant, submitter or review data. */
const publicShopSelect = Prisma.validator<Prisma.GearUpShopSelect>()({
  placeId: true,
  offerTypes: true,
  sports: true,
  categories: true,
  paymentMethods: true,
  place: {
    select: {
      ...canonicalPlaceSelect,
      ownerships: {
        where: { revokedAt: null },
        select: { id: true },
        take: 1,
      },
    },
  },
});

/** Applicant-facing and moderation reads add status, review outcome and the people involved. */
const managedShopSelect = Prisma.validator<Prisma.GearUpShopSelect>()({
  ...publicShopSelect,
  moderationStatus: true,
  reviewedAt: true,
  reviewNote: true,
});

const reviewShopSelect = Prisma.validator<Prisma.GearUpShopSelect>()({
  ...managedShopSelect,
  submittedBy: {
    select: { id: true, presentation: { select: { username: true, displayName: true } } },
  },
  place: {
    select: {
      ...publicShopSelect.place.select,
      createdAt: true,
      suggestedBy: {
        select: {
          id: true,
          presentation: { select: { username: true, displayName: true } },
        },
      },
    },
  },
});

type GearUpShopRow = Prisma.GearUpShopGetPayload<{ select: typeof publicShopSelect }>;

function publicShop(
  row: GearUpShopRow,
  images: readonly {
    id: string;
    placeId: string;
    imageUrl: string;
    sortOrder: number;
  }[],
): PublicGearUpShop {
  return {
    place: canonicalPlaceSummary(row.place, images),
    offerTypes: row.offerTypes,
    sports: row.sports,
    categories: row.categories,
    paymentMethods: row.paymentMethods,
    verifiedOwner: row.place.ownerships.length > 0,
  };
}

/** Upper bound on distinct city names, and on Houma names, offered as discovery filter choices. */
const PUBLIC_LOCATION_OPTION_LIMIT = 500;

/** Upper bound on eligible shops read to order the whole set by distance. */
const PUBLIC_NEARBY_SCAN_LIMIT = 5000;

export class PrismaGearUpRepository implements GearUpRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async listPublic(input: GearUpListQueryInput, origin?: GeographicOrigin) {
    const q = input.q?.trim();
    const where: Prisma.GearUpShopWhereInput = {
      moderationStatus: "APPROVED",
      ...(input.offer ? { offerTypes: { has: input.offer } } : {}),
      ...(input.sport ? { sports: { has: input.sport } } : {}),
      ...(input.category ? { categories: { has: input.category } } : {}),
      place: {
        moderationStatus: "APPROVED",
        archivedAt: null,
        discoveries: { some: { kind: "GEAR_UP" } },
        ...(input.source ? { submissionOrigin: input.source } : {}),
        ...(input.city ? { city: { equals: input.city, mode: "insensitive" } } : {}),
        ...(input.houma ? { houma: { equals: input.houma, mode: "insensitive" } } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { address: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
    };
    const orderBy: Prisma.GearUpShopOrderByWithRelationInput[] = [
      { updatedAt: "desc" },
      { placeId: "asc" },
    ];

    let rows: GearUpShopRow[];
    if (origin) {
      // Distance order is decided over the whole eligible set, then only the page is loaded in full.
      const located = await this.db.gearUpShop.findMany({
        where,
        select: { placeId: true, place: { select: { latitude: true, longitude: true } } },
        orderBy,
        take: PUBLIC_NEARBY_SCAN_LIMIT,
      });
      const ids = nearestFirst(located, origin, ({ place }) => {
        const coordinates = {
          latitude: place.latitude?.toNumber() ?? null,
          longitude: place.longitude?.toNumber() ?? null,
        };
        return isGeographicCoordinates(coordinates) ? coordinates : null;
      })
        .slice(0, input.limit)
        .map(({ placeId }) => placeId);
      const page = await this.db.gearUpShop.findMany({
        // Eligibility is re-applied: a shop that lost it between the two reads must not appear.
        where: { ...where, placeId: { in: ids } },
        select: publicShopSelect,
      });
      const byId = new Map(page.map((row) => [row.placeId, row]));
      rows = ids.flatMap((id) => byId.get(id) ?? []);
    } else {
      rows = await this.db.gearUpShop.findMany({
        where,
        select: publicShopSelect,
        orderBy,
        take: input.limit,
      });
    }
    const images = await this.images(rows.map((row) => row.placeId));
    return rows.map((row) => publicShop(row, images.get(row.placeId) ?? []));
  }

  async locationOptions(input: GearUpLocationQueryInput): Promise<GearUpLocationOptions> {
    const eligible: Prisma.PlaceWhereInput = {
      moderationStatus: "APPROVED",
      archivedAt: null,
      discoveries: { some: { kind: "GEAR_UP" } },
      gearUpShop: { is: { moderationStatus: "APPROVED" } },
    };
    const city = input.city?.trim();
    // One extra row per list reveals whether the bound cut it off.
    const [cityRows, houmaRows] = await Promise.all([
      this.db.place.findMany({
        where: { ...eligible, city: { not: null } },
        distinct: ["city"],
        select: { city: true },
        orderBy: { city: "asc" },
        take: PUBLIC_LOCATION_OPTION_LIMIT + 1,
      }),
      this.db.place.findMany({
        where: {
          ...eligible,
          houma: { not: null },
          ...(city ? { city: { equals: city, mode: "insensitive" } } : {}),
        },
        distinct: ["houma"],
        select: { houma: true },
        orderBy: { houma: "asc" },
        take: PUBLIC_LOCATION_OPTION_LIMIT + 1,
      }),
    ]);
    // Filters match case-insensitively, so the options are de-duplicated the same way.
    const names = (values: readonly (string | null)[]) => {
      const unique = new Map<string, string>();
      for (const value of values.slice(0, PUBLIC_LOCATION_OPTION_LIMIT)) {
        const name = value?.trim();
        if (name && !unique.has(name.toLowerCase())) unique.set(name.toLowerCase(), name);
      }
      return [...unique.values()];
    };
    return {
      cities: names(cityRows.map((row) => row.city)),
      houmas: names(houmaRows.map((row) => row.houma)),
      truncated:
        cityRows.length > PUBLIC_LOCATION_OPTION_LIMIT ||
        houmaRows.length > PUBLIC_LOCATION_OPTION_LIMIT,
    };
  }

  async getPublic(placeId: string) {
    const row = await this.db.gearUpShop.findFirst({
      where: {
        placeId,
        moderationStatus: "APPROVED",
        place: {
          moderationStatus: "APPROVED",
          archivedAt: null,
          discoveries: { some: { kind: "GEAR_UP" } },
        },
      },
      select: publicShopSelect,
    });
    if (!row) return null;
    const images = await this.images([placeId]);
    return publicShop(row, images.get(placeId) ?? []);
  }

  async suggest(
    userId: string,
    input: GearUpShopSuggestionInput,
  ): Promise<GearUpShopSuggestionResult> {
    return this.db.$transaction(async (tx) => {
      const place = await suggestCanonicalPlace(
        tx,
        userId,
        input.place,
        input.place.submissionOrigin,
        "GEAR_UP",
      );
      const shop = await tx.gearUpShop.upsert({
        where: { placeId: place.place.id },
        create: {
          placeId: place.place.id,
          offerTypes: input.shop.offerTypes,
          sports: input.shop.sports,
          categories: input.shop.categories,
          paymentMethods: input.shop.paymentMethods,
          submittedByUserId: userId,
        },
        update: {},
        select: { moderationStatus: true },
      });
      return { ...place, shopModerationStatus: shop.moderationStatus };
    });
  }

  async listSubmitted(userId: string): Promise<readonly ManagedGearUpShop[]> {
    const rows = await this.db.gearUpShop.findMany({
      where: { submittedByUserId: userId, place: { archivedAt: null } },
      select: managedShopSelect,
      orderBy: [{ createdAt: "desc" }, { placeId: "asc" }],
    });
    const images = await this.images(rows.map((row) => row.placeId));
    return rows.map((row) => ({
      ...publicShop(row, images.get(row.placeId) ?? []),
      moderationStatus: row.moderationStatus,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      reviewNote: row.reviewNote,
    }));
  }

  async getManaged(placeId: string): Promise<ManagedGearUpShop | null> {
    const row = await this.db.gearUpShop.findUnique({
      where: { placeId },
      select: managedShopSelect,
    });
    if (!row) return null;
    const images = await this.images([placeId]);
    return {
      ...publicShop(row, images.get(placeId) ?? []),
      moderationStatus: row.moderationStatus,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      reviewNote: row.reviewNote,
    };
  }

  async updateShop(placeId: string, input: GearUpShopUpdateInput) {
    await this.db.gearUpShop.update({
      where: { placeId },
      data: {
        ...(input.offerTypes !== undefined ? { offerTypes: input.offerTypes } : {}),
        ...(input.sports !== undefined ? { sports: input.sports } : {}),
        ...(input.categories !== undefined ? { categories: input.categories } : {}),
        ...(input.paymentMethods !== undefined ? { paymentMethods: input.paymentMethods } : {}),
      },
    });
    return this.getManaged(placeId);
  }

  async pending(): Promise<readonly GearUpReviewQueueItem[]> {
    const rows = await this.db.gearUpShop.findMany({
      where: {
        moderationStatus: "PENDING",
        place: { archivedAt: null },
      },
      select: reviewShopSelect,
      orderBy: [{ createdAt: "asc" }, { placeId: "asc" }],
    });
    const images = await this.images(rows.map((row) => row.placeId));
    return rows
      .filter((row) => row.place.suggestedBy.presentation)
      .map((row) => ({
        placeId: row.placeId,
        status: row.moderationStatus,
        createdAt: row.place.createdAt.toISOString(),
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        reviewNote: row.reviewNote,
        applicant: row.submittedBy?.presentation
          ? {
              userId: row.submittedBy.id,
              username: row.submittedBy.presentation.username,
              displayName: row.submittedBy.presentation.displayName,
            }
          : null,
        placeSubmitter: {
          userId: row.place.suggestedBy.id,
          username: row.place.suggestedBy.presentation!.username,
          displayName: row.place.suggestedBy.presentation!.displayName,
        },
        shop: publicShop(row, images.get(row.placeId) ?? []),
      }));
  }

  async review(
    actorUserId: string,
    placeId: string,
    input: GearUpModerationDecision,
  ): Promise<boolean> {
    const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    return this.db.$transaction(async (tx) => {
      const target = await tx.gearUpShop.findFirst({
        where: { placeId, moderationStatus: "PENDING", place: { archivedAt: null } },
        select: { place: { select: { moderationStatus: true } } },
      });
      if (!target) return false;

      if (target.place.moderationStatus === "PENDING") {
        if (!(await reviewPendingPlace(tx, actorUserId, placeId, input))) {
          return false;
        }
      }

      const reviewedAt = new Date();
      const shopResult = await tx.gearUpShop.updateMany({
        where: { placeId, moderationStatus: "PENDING" },
        data: {
          moderationStatus: status,
          reviewedByUserId: actorUserId,
          reviewedAt,
          reviewNote: input.note ?? null,
        },
      });
      if (!shopResult.count) return false;

      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: `GEAR_UP_SHOP_${status}`,
          entityType: "GearUpShop",
          entityId: placeId,
          metadata: { note: input.note ?? null },
        },
        tx,
      );
      return true;
    });
  }

  private async images(placeIds: readonly string[]) {
    if (!placeIds.length) return new Map();
    const rows = await this.db.placeImage.findMany({
      where: { placeId: { in: [...placeIds] } },
      orderBy: [{ placeId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
    });
    return groupCanonicalPlaceImages(rows);
  }
}
