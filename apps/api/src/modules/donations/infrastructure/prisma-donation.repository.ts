import { Prisma, type PrismaClient } from "@hooma/database";
import type { DonationClaimStatus } from "@hooma/contracts/donations";
import type { DonationListQuery, DonationOfferCreateInput } from "@hooma/contracts/donations";
import { DONATION_IMAGE_RECONCILE_TOPIC } from "@hooma/contracts/donations";
import { donationImageCleanupPayloadSchema } from "@hooma/contracts/donations";
import type { DonationImageRepository } from "../application/donation-image.repository.js";
import { randomUUID } from "node:crypto";
import { DonationError } from "../domain/donation-error.js";
import type {
  DonationClaimMutationResult,
  DonationClaimRecord,
  DonationImageRecord,
  DonationOfferPage,
  DonationOfferRecord,
  DonationRepository,
  DonationVisibilityContext,
  DonationVisibilityReader,
} from "../application/donation.repository.js";

const consumedClaimStatuses = ["ACCEPTED", "FULFILLED"] as const;

const offerSelect = Prisma.validator<Prisma.DonationOfferSelect>()({
  id: true,
  createdByUserId: true,
  publisherCommunityId: true,
  publisherTeamId: true,
  publisherAthletesCommunityId: true,
  audienceScope: true,
  audienceCommunityId: true,
  audienceAthletesCommunityId: true,
  donationType: true,
  sport: true,
  subcategoryId: true,
  needId: true,
  taxonomySubcategory: { select: { id: true, slug: true, label: true } },
  taxonomyNeed: { select: { id: true, slug: true, label: true, kind: true } },
  title: true,
  description: true,
  quantityOffered: true,
  sizeLabel: true,
  condition: true,
  placeId: true,
  city: true,
  houma: true,
  fullAddress: true,
  locationNote: true,
  expiresAt: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  images: {
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: {
      id: true,
      donationOfferId: true,
      sortOrder: true,
      source: true,
      objectKey: true,
      externalUrl: true,
      contentType: true,
      sizeBytes: true,
      createdAt: true,
      updatedAt: true,
    },
  },
  claims: { where: { status: { in: [...consumedClaimStatuses] } }, select: { quantity: true } },
});
type OfferRow = Prisma.DonationOfferGetPayload<{ select: typeof offerSelect }>;
const claimSelect = Prisma.validator<Prisma.DonationClaimSelect>()({
  id: true,
  donationOfferId: true,
  claimantUserId: true,
  quantity: true,
  message: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  acceptedAt: true,
  declinedAt: true,
  withdrawnAt: true,
  fulfilledAt: true,
});
type ClaimRow = Prisma.DonationClaimGetPayload<{ select: typeof claimSelect }>;

function offer(row: OfferRow): DonationOfferRecord {
  const { claims, ...data } = row;
  return {
    ...data,
    availableQuantity: Math.max(
      0,
      row.quantityOffered - claims.reduce((sum, c) => sum + c.quantity, 0),
    ),
    images: data.images.map((image): DonationImageRecord => ({
      ...image,
      source: image.source as "UPLOAD" | "EXTERNAL_URL",
      contentType: image.contentType as DonationImageRecord["contentType"],
    })),
  };
}
function claim(row: ClaimRow): DonationClaimRecord {
  return row;
}
function page(rows: OfferRow[], limit: number): DonationOfferPage {
  const result = rows.slice(0, limit);
  return {
    items: result.map(offer),
    nextCursor: rows.length > limit ? (result.at(-1)?.id ?? null) : null,
  };
}
function filters(input: DonationListQuery): Prisma.DonationOfferWhereInput {
  return {
    status: "OPEN",
    ...(input.donationType ? { donationType: input.donationType } : {}),
    ...(input.sport ? { sport: input.sport } : {}),
    ...(input.subcategoryId ? { subcategoryId: input.subcategoryId } : {}),
    ...(input.needId ? { needId: input.needId } : {}),
    ...(input.city ? { city: { equals: input.city, mode: "insensitive" } } : {}),
    ...(input.houma ? { houma: { equals: input.houma, mode: "insensitive" } } : {}),
    ...(input.q
      ? {
          OR: [
            { title: { contains: input.q, mode: "insensitive" } },
            { description: { contains: input.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}
function memberAudienceTargets(userId: string, context: DonationVisibilityContext) {
  return [
    { field: "createdByUserId", ids: [userId] },
    { field: "audienceCommunityId", ids: context.communityIds, scope: "HOOMA_COMMUNITY" },
    {
      field: "audienceAthletesCommunityId",
      ids: context.athletesCommunityIds,
      scope: "ATHLETES_COMMUNITY",
    },
    { field: "publisherCommunityId", ids: context.communityIds },
    { field: "publisherTeamId", ids: context.teamIds },
    { field: "publisherAthletesCommunityId", ids: context.athletesCommunityIds },
  ] as const;
}
const visibleAudience = (
  userId: string,
  context: DonationVisibilityContext,
): Prisma.DonationOfferWhereInput => ({
  OR: [
    { audienceScope: "PUBLIC" },
    ...memberAudienceTargets(userId, context).map((target) => ({
      [target.field]: { in: [...target.ids] },
      ...("scope" in target ? { audienceScope: target.scope } : {}),
    })),
  ],
});

/** Same audience rules as the owning list. Only code-defined fields are emitted as SQL identifiers. */
function discoveryAudience(member?: {
  readonly userId: string;
  readonly context: DonationVisibilityContext;
}) {
  const targets = member ? memberAudienceTargets(member.userId, member.context) : [];
  const rules = [
    Prisma.sql`offer."audienceScope" = 'PUBLIC'`,
    ...targets
      .filter(({ ids }) => ids.length > 0)
      .map((target) => {
        const field = Prisma.raw(`"${target.field}"`);
        const scope =
          "scope" in target
            ? Prisma.sql`AND offer."audienceScope" = CAST(${target.scope} AS "HelpAudienceScope")`
            : Prisma.empty;
        return Prisma.sql`(offer.${field} IN (${Prisma.join(target.ids)}) ${scope})`;
      }),
  ];
  return Prisma.join(rules, " OR ");
}
function isUnique(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export class PrismaDonationRepository
  implements DonationRepository, DonationVisibilityReader, DonationImageRepository
{
  constructor(private readonly db: PrismaClient) {}
  async create(userId: string, input: DonationOfferCreateInput): Promise<DonationOfferRecord> {
    const result = await this.db.donationOffer.create({
      data: {
        createdByUserId: userId,
        publisherCommunityId: input.publisher.publisherCommunityId ?? null,
        publisherTeamId: input.publisher.publisherTeamId ?? null,
        publisherAthletesCommunityId: input.publisher.publisherAthletesCommunityId ?? null,
        audienceScope: input.audience.scope,
        audienceCommunityId:
          input.audience.scope === "HOOMA_COMMUNITY" ? input.audience.communityId : null,
        audienceAthletesCommunityId:
          input.audience.scope === "ATHLETES_COMMUNITY" ? input.audience.athletesCommunityId : null,
        donationType: input.donationType,
        sport: input.donationType === "SPORT" ? (input.sport ?? null) : null,
        subcategoryId: input.subcategoryId,
        needId: input.needId,
        title: input.title,
        description: input.description,
        quantityOffered: input.quantityOffered,
        sizeLabel: input.sizeLabel ?? null,
        condition: input.condition,
        placeId: input.placeId ?? null,
        city: input.city ?? null,
        houma: input.houma ?? null,
        fullAddress: input.fullAddress ?? null,
        locationNote: input.locationNote ?? null,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      },
      select: offerSelect,
    });
    return offer(result);
  }
  async listPublic(input: DonationListQuery) {
    const rows = await this.db.donationOffer.findMany({
      where: {
        ...filters(input),
        audienceScope: "PUBLIC",
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: offerSelect,
    });
    return page(rows, input.limit);
  }
  async listVisibleToMember(
    userId: string,
    context: DonationVisibilityContext,
    input: DonationListQuery,
  ) {
    const rows = await this.db.donationOffer.findMany({
      where: {
        ...filters(input),
        AND: [visibleAudience(userId, context)],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: offerSelect,
    });
    return page(rows, input.limit);
  }
  async listDiscoverable(
    now: Date,
    limit: number,
    member?: { readonly userId: string; readonly context: DonationVisibilityContext },
  ) {
    return this.db.$transaction(
      async (tx) => {
        const ids = await tx.$queryRaw<{ id: string }[]>`
        SELECT offer.id
        FROM "DonationOffer" offer
        WHERE offer.status = 'OPEN'
          AND (offer."expiresAt" IS NULL OR offer."expiresAt" > CAST(${now.toISOString()} AS timestamp))
          AND (${discoveryAudience(member)})
          AND offer."quantityOffered" > (
            SELECT COALESCE(SUM(claim.quantity), 0)
            FROM "DonationClaim" claim
            WHERE claim."donationOfferId" = offer.id
              AND claim.status IN (${Prisma.join(
                consumedClaimStatuses.map(
                  (status) => Prisma.sql`CAST(${status} AS "DonationClaimStatus")`,
                ),
              )})
          )
        ORDER BY offer."createdAt" DESC, offer.id DESC
        LIMIT ${limit + 1}
      `;
        if (!ids.length) return page([], limit);
        const rows = await tx.donationOffer.findMany({
          where: { id: { in: ids.map(({ id }) => id) } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: offerSelect,
        });
        return page(rows, limit);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async getPublic(id: string) {
    const row = await this.db.donationOffer.findFirst({
      where: { id, audienceScope: "PUBLIC", status: "OPEN" },
      select: offerSelect,
    });
    return row ? offer(row) : null;
  }
  async getVisibleToMember(userId: string, context: DonationVisibilityContext, id: string) {
    const row = await this.db.donationOffer.findFirst({
      where: { id, AND: [visibleAudience(userId, context)] },
      select: offerSelect,
    });
    return row ? offer(row) : null;
  }
  async getById(id: string) {
    const row = await this.db.donationOffer.findUnique({ where: { id }, select: offerSelect });
    return row ? offer(row) : null;
  }
  async createClaim(input: {
    donationOfferId: string;
    claimantUserId: string;
    quantity: number;
    message: string;
    now: Date;
  }): Promise<DonationClaimMutationResult> {
    try {
      const created = await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "DonationOffer" WHERE "id" = ${input.donationOfferId} FOR UPDATE`;
        const row = await tx.donationOffer.findUnique({
          where: { id: input.donationOfferId },
          select: { status: true, expiresAt: true },
        });
        if (!row || row.status !== "OPEN" || (row.expiresAt && row.expiresAt <= input.now))
          return null;
        const { now, ...data } = input;
        void now;
        return tx.donationClaim.create({ data, select: claimSelect });
      });
      return created ? { kind: "UPDATED", claim: claim(created) } : { kind: "OFFER_NOT_CLAIMABLE" };
    } catch (error) {
      if (isUnique(error)) return { kind: "CLAIM_ALREADY_EXISTS" };
      throw error;
    }
  }
  async listClaims(offerId: string) {
    return (
      await this.db.donationClaim.findMany({
        where: { donationOfferId: offerId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: claimSelect,
      })
    ).map(claim);
  }
  async getClaimByClaimant(offerId: string, userId: string) {
    const row = await this.db.donationClaim.findUnique({
      where: {
        donationOfferId_claimantUserId: { donationOfferId: offerId, claimantUserId: userId },
      },
      select: claimSelect,
    });
    return row ? claim(row) : null;
  }
  async getClaimById(offerId: string, claimId: string) {
    const row = await this.db.donationClaim.findFirst({
      where: { id: claimId, donationOfferId: offerId },
      select: claimSelect,
    });
    return row ? claim(row) : null;
  }
  async acceptClaim(
    offerId: string,
    claimId: string,
    now: Date,
  ): Promise<DonationClaimMutationResult> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DonationOffer" WHERE "id" = ${offerId} FOR UPDATE`;
      const offerRow = await tx.donationOffer.findUnique({
        where: { id: offerId },
        select: {
          status: true,
          expiresAt: true,
          quantityOffered: true,
          claims: {
            where: { status: { in: [...consumedClaimStatuses] } },
            select: { quantity: true },
          },
        },
      });
      const c = await tx.donationClaim.findFirst({
        where: { id: claimId, donationOfferId: offerId },
        select: claimSelect,
      });
      if (!offerRow || !c) return { kind: "NOT_FOUND" };
      if (c.status !== "PENDING") return { kind: "CLAIM_NOT_PENDING" };
      if (offerRow.status !== "OPEN" || (offerRow.expiresAt && offerRow.expiresAt <= now))
        return { kind: "OFFER_NOT_CLAIMABLE" };
      if (
        offerRow.quantityOffered - offerRow.claims.reduce((n, x) => n + x.quantity, 0) <
        c.quantity
      )
        return { kind: "INSUFFICIENT_STOCK" };
      const updated = await tx.donationClaim.update({
        where: { id: claimId },
        data: { status: "ACCEPTED", acceptedAt: now },
        select: claimSelect,
      });
      return { kind: "UPDATED", claim: claim(updated) };
    });
  }
  private async transition(
    offerId: string,
    claimId: string,
    from: DonationClaimStatus,
    to: DonationClaimStatus,
    now: Date,
  ): Promise<DonationClaimMutationResult> {
    const updated = await this.db.donationClaim.updateMany({
      where: { id: claimId, donationOfferId: offerId, status: from },
      data: {
        status: to,
        ...(to === "DECLINED" ? { declinedAt: now } : {}),
        ...(to === "WITHDRAWN" ? { withdrawnAt: now } : {}),
        ...(to === "FULFILLED" ? { fulfilledAt: now } : {}),
      },
    });
    if (!updated.count)
      return (await this.getClaimById(offerId, claimId))
        ? { kind: from === "ACCEPTED" ? "CLAIM_NOT_ACCEPTED" : "CLAIM_NOT_PENDING" }
        : { kind: "NOT_FOUND" };
    if (to === "FULFILLED") {
      const remaining = await this.db.donationClaim.count({
        where: { donationOfferId: offerId, status: "ACCEPTED" },
      });
      const offerRow = await this.db.donationOffer.findUnique({
        where: { id: offerId },
        select: {
          quantityOffered: true,
          claims: { where: { status: "FULFILLED" }, select: { quantity: true } },
        },
      });
      const fulfilledQty = offerRow?.claims.reduce((n, x) => n + x.quantity, 0) ?? 0;
      if (offerRow && fulfilledQty >= offerRow.quantityOffered && remaining === 0)
        await this.db.donationOffer.updateMany({
          where: { id: offerId, status: "OPEN" },
          data: { status: "FULFILLED" },
        });
    }
    const row = await this.getClaimById(offerId, claimId);
    return row ? { kind: "UPDATED", claim: row } : { kind: "NOT_FOUND" };
  }
  declineClaim(id: string, claimId: string, now: Date) {
    return this.transition(id, claimId, "PENDING", "DECLINED", now);
  }
  withdrawClaim(id: string, claimId: string, now: Date) {
    return this.transition(id, claimId, "PENDING", "WITHDRAWN", now);
  }
  fulfillClaim(id: string, claimId: string, now: Date) {
    return this.transition(id, claimId, "ACCEPTED", "FULFILLED", now);
  }
  async cancel(id: string, now: Date) {
    const updated = await this.db.donationOffer.updateMany({
      where: { id, status: "OPEN" },
      data: { status: "CANCELLED", updatedAt: now },
    });
    return updated.count ? this.getById(id) : null;
  }
  async pickupAddress(id: string) {
    const row = await this.db.donationOffer.findUnique({
      where: { id },
      select: { fullAddress: true },
    });
    return row?.fullAddress ?? null;
  }
  async expireDue(now: Date) {
    const result = await this.db.donationOffer.updateMany({
      where: { status: "OPEN", expiresAt: { lte: now } },
      data: { status: "EXPIRED", updatedAt: now },
    });
    return result.count;
  }
  async memberContext(userId: string): Promise<DonationVisibilityContext> {
    const [communities, teams, athletes] = await Promise.all([
      this.db.communityMembership.findMany({
        where: { userId, leftAt: null, community: { status: "ACTIVE" } },
        select: { communityId: true },
      }),
      this.db.teamResponsibilityAssignment.findMany({
        where: { userId, revokedAt: null, team: { status: "ACTIVE" } },
        select: { teamId: true },
      }),
      this.db.athletesMembership.findMany({
        where: { userId, leftAt: null, athletesCommunity: { status: "ACTIVE" } },
        select: { athletesCommunityId: true },
      }),
    ]);
    return {
      communityIds: communities.map((x) => x.communityId),
      teamIds: teams.map((x) => x.teamId),
      athletesCommunityIds: athletes.map((x) => x.athletesCommunityId),
    };
  }
  async communityRole(communityId: string, userId: string) {
    const row = await this.db.communityMembership.findFirst({
      where: { communityId, userId, leftAt: null, community: { status: "ACTIVE" } },
      select: { role: true },
    });
    return row?.role ?? null;
  }
  async teamResponsibility(teamId: string, userId: string) {
    const rows = await this.db.teamResponsibilityAssignment.findMany({
      where: { teamId, userId, revokedAt: null, team: { status: "ACTIVE" } },
      select: { role: true },
    });
    return rows.some((x) => x.role === "COACH")
      ? ("COACH" as const)
      : rows.some((x) => x.role === "ASSISTANT")
        ? ("ASSISTANT" as const)
        : null;
  }
  async athletesRole(id: string, userId: string) {
    const row = await this.db.athletesMembership.findFirst({
      where: {
        athletesCommunityId: id,
        userId,
        leftAt: null,
        athletesCommunity: { status: "ACTIVE" },
      },
      select: { role: true },
    });
    return row?.role ?? null;
  }
  async isCommunityMember(id: string, userId: string) {
    return Boolean(await this.communityRole(id, userId));
  }
  async isAthletesMember(id: string, userId: string) {
    return Boolean(await this.athletesRole(id, userId));
  }

  async reserveUpload(
    mediaId: string,
    offerId: string,
    _imageId: string,
    objectKey: string,
  ): Promise<number> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DonationOffer" WHERE "id" = ${offerId} FOR UPDATE`;
      const existing = await tx.donationImage.findMany({
        where: { donationOfferId: offerId },
        select: { sortOrder: true },
      });
      const pending = await tx.outboxEvent.findMany({
        where: { topic: DONATION_IMAGE_RECONCILE_TOPIC, aggregateId: offerId, status: "PENDING" },
        select: { payload: true },
      });
      const occupied = new Set([
        ...existing.map((row) => row.sortOrder),
        ...pending
          .map((row) => Number((row.payload as { sortOrder?: unknown }).sortOrder))
          .filter(Number.isInteger),
      ]);
      const sortOrder = [0, 1, 2, 3].find((slot) => !occupied.has(slot));
      if (sortOrder === undefined)
        throw new DonationError(
          "DONATION_IMAGE_LIMIT_REACHED",
          "A Donation can have at most four photos",
        );
      await tx.outboxEvent.create({
        data: {
          id: mediaId,
          topic: DONATION_IMAGE_RECONCILE_TOPIC,
          aggregateType: "DonationImage",
          aggregateId: offerId,
          payload: { donationOfferId: offerId, imageId: mediaId, objectKey, sortOrder },
          availableAt: new Date(Date.now() + 60 * 60_000),
        },
      });
      return sortOrder;
    });
  }
  async finishUpload(input: {
    mediaId: string;
    offerId: string;
    imageId: string;
    objectKey: string;
    sortOrder: number;
    contentType: "image/jpeg" | "image/png" | "image/webp";
    sizeBytes: number;
  }): Promise<DonationImageRecord> {
    return this.db.$transaction(async (tx) => {
      const pendingIntent = await tx.outboxEvent.findUnique({ where: { id: input.mediaId } });
      if (
        !pendingIntent ||
        pendingIntent.topic !== DONATION_IMAGE_RECONCILE_TOPIC ||
        pendingIntent.status !== "PENDING"
      ) {
        throw new Error("Donation photo upload intent expired");
      }
      const payload = donationImageCleanupPayloadSchema.parse(pendingIntent.payload);
      if (
        pendingIntent.aggregateId !== input.offerId ||
        payload.donationOfferId !== input.offerId ||
        payload.imageId !== input.imageId ||
        payload.objectKey !== input.objectKey ||
        payload.sortOrder !== input.sortOrder
      ) {
        throw new Error("Donation photo upload intent does not match persisted media");
      }
      const intent = await tx.outboxEvent.deleteMany({
        where: { id: input.mediaId, topic: DONATION_IMAGE_RECONCILE_TOPIC, status: "PENDING" },
      });
      if (intent.count !== 1) throw new Error("Photo upload intent expired");
      const image = await tx.donationImage.create({
        data: {
          id: input.imageId,
          donationOfferId: input.offerId,
          sortOrder: input.sortOrder,
          source: "UPLOAD",
          objectKey: input.objectKey,
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
        },
      });
      return image as DonationImageRecord;
    });
  }
  async addExternal(offerId: string, url: string): Promise<DonationImageRecord> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DonationOffer" WHERE "id" = ${offerId} FOR UPDATE`;
      const rows = await tx.donationImage.findMany({
        where: { donationOfferId: offerId },
        select: { sortOrder: true },
      });
      const slot = [0, 1, 2, 3].find(
        (candidate) => !rows.some((row) => row.sortOrder === candidate),
      );
      if (slot === undefined)
        throw new DonationError(
          "DONATION_IMAGE_LIMIT_REACHED",
          "A Donation can have at most four photos",
        );
      const row = await tx.donationImage.create({
        data: {
          donationOfferId: offerId,
          sortOrder: slot,
          source: "EXTERNAL_URL",
          externalUrl: url,
        },
      });
      return row as DonationImageRecord;
    });
  }
  async get(offerId: string, imageId: string) {
    const row = await this.db.donationImage.findFirst({
      where: { id: imageId, donationOfferId: offerId },
    });
    return row as DonationImageRecord | null;
  }
  async list(offerId: string) {
    return (await this.db.donationImage.findMany({
      where: { donationOfferId: offerId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    })) as DonationImageRecord[];
  }
  async reorder(offerId: string, imageIds: readonly string[]) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DonationOffer" WHERE "id" = ${offerId} FOR UPDATE`;
      const rows = await tx.donationImage.findMany({
        where: { donationOfferId: offerId },
        select: { id: true },
      });
      if (rows.length !== imageIds.length || rows.some((row) => !imageIds.includes(row.id)))
        throw new DonationError(
          "DONATION_IMAGE_ORDER_INVALID",
          "Photo order must include every current photo exactly once",
        );
      for (let index = 0; index < imageIds.length; index++) {
        const id = imageIds[index];
        if (id) await tx.donationImage.update({ where: { id }, data: { sortOrder: index } });
      }
      return (await tx.donationImage.findMany({
        where: { donationOfferId: offerId },
        orderBy: { sortOrder: "asc" },
      })) as DonationImageRecord[];
    });
  }
  async remove(offerId: string, imageId: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DonationOffer" WHERE "id" = ${offerId} FOR UPDATE`;
      const row = await tx.donationImage.findFirst({
        where: { id: imageId, donationOfferId: offerId },
      });
      if (!row) return null;
      await tx.donationImage.delete({ where: { id: imageId } });
      if (row.objectKey)
        await tx.outboxEvent.create({
          data: {
            id: randomUUID(),
            topic: DONATION_IMAGE_RECONCILE_TOPIC,
            aggregateType: "DonationImage",
            aggregateId: offerId,
            payload: { donationOfferId: offerId, imageId: row.id, objectKey: row.objectKey },
            availableAt: new Date(),
          },
        });
      const rest = await tx.donationImage.findMany({
        where: { donationOfferId: offerId },
        orderBy: { sortOrder: "asc" },
        select: { id: true },
      });
      for (let index = 0; index < rest.length; index++) {
        const row = rest[index];
        if (row)
          await tx.donationImage.update({ where: { id: row.id }, data: { sortOrder: index } });
      }
      return row as DonationImageRecord;
    });
  }
}
