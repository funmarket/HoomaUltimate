import { Prisma, type PrismaClient } from "@hooma/database";
import { randomUUID } from "node:crypto";
import {
  FUNDRAISER_COVER_RECONCILE_TOPIC,
  fundraiserCoverCleanupPayloadSchema,
} from "@hooma/contracts/fundraising";
import type {
  FundraiserContributionCreateInput,
  FundraiserCreateInput,
  FundraiserListQuery,
  FundraiserStatus,
  FundraiserUpdateInput,
} from "@hooma/contracts/fundraising";
import type { CashCurrency } from "@hooma/contracts/money";
import type {
  FundraiserAuthorityReader,
  FundraiserContributionCreateResult,
  FundraiserContributionRecord,
  FundraiserContributionTransitionResult,
  FundraiserCoverRecord,
  FundraiserMutationResult,
  FundraiserPage,
  FundraiserRecord,
  FundraiserRepository,
  FundraiserUpdateRecord,
  FundraiserVisibilityContext,
} from "../application/fundraising.repository.js";

const campaignSelect = Prisma.validator<Prisma.FundraiserSelect>()({
  id: true,
  createdByUserId: true,
  publisherCommunityId: true,
  publisherTeamId: true,
  publisherAthletesCommunityId: true,
  audienceScope: true,
  audienceCommunityId: true,
  audienceAthletesCommunityId: true,
  category: true,
  title: true,
  summary: true,
  description: true,
  goalAmountMinor: true,
  currency: true,
  status: true,
  deadline: true,
  createdAt: true,
  updatedAt: true,
  publisherCommunity: { select: { name: true } },
  publisherTeam: { select: { name: true } },
  publisherAthletesCommunity: { select: { name: true } },
  audienceCommunity: { select: { name: true } },
  audienceAthletesCommunity: { select: { name: true } },
  cryptoDestination: { select: { network: true, tokenCode: true, address: true, memo: true } },
  media: { select: { id: true, objectKey: true, contentType: true, sizeBytes: true } },
});
type CampaignRow = Prisma.FundraiserGetPayload<{ select: typeof campaignSelect }>;

const contributionSelect = Prisma.validator<Prisma.FundraiserContributionSelect>()({
  id: true,
  fundraiserId: true,
  supporterUserId: true,
  amountMinor: true,
  currency: true,
  method: true,
  status: true,
  visibility: true,
  idempotencyKey: true,
  cryptoReference: true,
  createdAt: true,
  updatedAt: true,
  confirmedAt: true,
  voidedAt: true,
  events: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      eventType: true,
      fromStatus: true,
      toStatus: true,
      actorUserId: true,
      reason: true,
      createdAt: true,
    },
  },
});
type ContributionRow = Prisma.FundraiserContributionGetPayload<{
  select: typeof contributionSelect;
}>;

const updateSelect = Prisma.validator<Prisma.FundraiserUpdateSelect>()({
  id: true,
  fundraiserId: true,
  authorUserId: true,
  title: true,
  body: true,
  createdAt: true,
});

const coverSelect = Prisma.validator<Prisma.FundraiserMediaSelect>()({
  id: true,
  fundraiserId: true,
  objectKey: true,
  contentType: true,
  sizeBytes: true,
  createdAt: true,
  updatedAt: true,
});

function campaign(row: CampaignRow, raisedAmountMinor = 0, supporterCount = 0): FundraiserRecord {
  return {
    id: row.id,
    createdByUserId: row.createdByUserId,
    publisherCommunityId: row.publisherCommunityId,
    publisherTeamId: row.publisherTeamId,
    publisherAthletesCommunityId: row.publisherAthletesCommunityId,
    publisherLabel:
      row.publisherCommunity?.name ??
      row.publisherTeam?.name ??
      row.publisherAthletesCommunity?.name ??
      null,
    audienceScope: row.audienceScope,
    audienceCommunityId: row.audienceCommunityId,
    audienceAthletesCommunityId: row.audienceAthletesCommunityId,
    audienceLabel: row.audienceCommunity?.name ?? row.audienceAthletesCommunity?.name ?? null,
    category: row.category,
    title: row.title,
    summary: row.summary,
    description: row.description,
    goalAmountMinor: row.goalAmountMinor,
    raisedAmountMinor,
    supporterCount,
    currency: row.currency,
    status: row.status,
    deadline: row.deadline,
    cryptoDestination: row.cryptoDestination,
    media: row.media,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function contribution(row: ContributionRow): FundraiserContributionRecord {
  return {
    ...row,
    events: row.events,
  };
}

function update(
  row: Prisma.FundraiserUpdateGetPayload<{ select: typeof updateSelect }>,
): FundraiserUpdateRecord {
  return row;
}

function filters(
  input: FundraiserListQuery & { readonly discoveryAt?: Date },
): Prisma.FundraiserWhereInput {
  return {
    status: input.discoveryAt
      ? "ACTIVE"
      : { in: ["ACTIVE", "PAUSED", "COMPLETED", "CANCELLED", "EXPIRED"] },
    ...(input.discoveryAt
      ? { AND: [{ OR: [{ deadline: null }, { deadline: { gt: input.discoveryAt } }] }] }
      : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(input.q
      ? {
          OR: [
            { title: { contains: input.q, mode: "insensitive" } },
            { summary: { contains: input.q, mode: "insensitive" } },
            { description: { contains: input.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}

export class PrismaFundraiserRepository implements FundraiserRepository, FundraiserAuthorityReader {
  constructor(private readonly db: PrismaClient) {}

  async create(creatorUserId: string, input: FundraiserCreateInput): Promise<FundraiserRecord> {
    const row = await this.db.fundraiser.create({
      data: {
        createdByUserId: creatorUserId,
        publisherCommunityId: input.publisher.publisherCommunityId ?? null,
        publisherTeamId: input.publisher.publisherTeamId ?? null,
        publisherAthletesCommunityId: input.publisher.publisherAthletesCommunityId ?? null,
        audienceScope: input.audience.scope,
        audienceCommunityId:
          input.audience.scope === "HOOMA_COMMUNITY" ? input.audience.communityId : null,
        audienceAthletesCommunityId:
          input.audience.scope === "ATHLETES_COMMUNITY" ? input.audience.athletesCommunityId : null,
        category: input.category,
        title: input.title,
        summary: input.summary,
        description: input.description,
        goalAmountMinor: input.goalAmountMinor,
        currency: input.currency,
        deadline: input.deadline ? new Date(input.deadline) : null,
        ...(input.cryptoDestination
          ? {
              cryptoDestination: {
                create: { ...input.cryptoDestination, memo: input.cryptoDestination.memo ?? null },
              },
            }
          : {}),
      },
      select: campaignSelect,
    });
    return campaign(row);
  }

  async listPublic(
    input: FundraiserListQuery & { readonly discoveryAt?: Date },
  ): Promise<FundraiserPage> {
    return this.page(
      {
        ...filters(input),
        audienceScope: "PUBLIC",
      },
      input,
    );
  }

  async listVisibleToMember(
    _userId: string,
    context: FundraiserVisibilityContext,
    input: FundraiserListQuery & { readonly discoveryAt?: Date },
  ): Promise<FundraiserPage> {
    return this.page(
      {
        ...filters(input),
        OR: [
          { audienceScope: "PUBLIC" },
          ...(context.communityIds.length
            ? [
                {
                  audienceScope: "HOOMA_COMMUNITY" as const,
                  audienceCommunityId: { in: [...context.communityIds] },
                },
              ]
            : []),
          ...(context.athletesCommunityIds.length
            ? [
                {
                  audienceScope: "ATHLETES_COMMUNITY" as const,
                  audienceAthletesCommunityId: { in: [...context.athletesCommunityIds] },
                },
              ]
            : []),
        ],
      },
      input,
    );
  }

  async getPublic(id: string): Promise<FundraiserRecord | null> {
    const row = await this.db.fundraiser.findFirst({
      where: { id, audienceScope: "PUBLIC" },
      select: campaignSelect,
    });
    return row ? this.withTotals(row) : null;
  }

  async getVisibleToMember(
    _userId: string,
    context: FundraiserVisibilityContext,
    id: string,
  ): Promise<FundraiserRecord | null> {
    const row = await this.db.fundraiser.findFirst({
      where: {
        id,
        OR: [
          { audienceScope: "PUBLIC" },
          ...(context.communityIds.length
            ? [
                {
                  audienceScope: "HOOMA_COMMUNITY" as const,
                  audienceCommunityId: { in: [...context.communityIds] },
                },
              ]
            : []),
          ...(context.athletesCommunityIds.length
            ? [
                {
                  audienceScope: "ATHLETES_COMMUNITY" as const,
                  audienceAthletesCommunityId: { in: [...context.athletesCommunityIds] },
                },
              ]
            : []),
        ],
      },
      select: campaignSelect,
    });
    return row ? this.withTotals(row) : null;
  }

  async getById(id: string): Promise<FundraiserRecord | null> {
    const row = await this.db.fundraiser.findUnique({ where: { id }, select: campaignSelect });
    return row ? this.withTotals(row) : null;
  }

  async update(
    id: string,
    input: FundraiserUpdateInput,
    now: Date,
  ): Promise<FundraiserMutationResult> {
    const result = await this.db.$transaction(async (tx) => {
      const current = await tx.fundraiser.findUnique({ where: { id }, select: { status: true } });
      if (!current) return { kind: "NOT_FOUND" as const };
      if (current.status !== "ACTIVE" && current.status !== "PAUSED") {
        return { kind: "INVALID_STATUS" as const };
      }
      if (input.cryptoDestination !== undefined) {
        if (input.cryptoDestination === null) {
          await tx.fundraiserCryptoDestination.deleteMany({ where: { fundraiserId: id } });
        } else {
          await tx.fundraiserCryptoDestination.upsert({
            where: { fundraiserId: id },
            create: {
              fundraiserId: id,
              ...input.cryptoDestination,
              memo: input.cryptoDestination.memo ?? null,
            },
            update: {
              ...input.cryptoDestination,
              memo: input.cryptoDestination.memo ?? null,
            },
          });
        }
      }
      await tx.fundraiser.update({
        where: { id },
        data: {
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.goalAmountMinor !== undefined
            ? { goalAmountMinor: input.goalAmountMinor }
            : {}),
          ...(input.deadline !== undefined
            ? { deadline: input.deadline ? new Date(input.deadline) : null }
            : {}),
          updatedAt: now,
        },
      });
      return { kind: "UPDATED" as const };
    });
    if (result.kind !== "UPDATED") return result;
    const fundraiser = await this.getById(id);
    return fundraiser ? { kind: "UPDATED", fundraiser } : { kind: "NOT_FOUND" };
  }

  async changeStatus(
    id: string,
    status: FundraiserStatus,
    now: Date,
  ): Promise<FundraiserMutationResult> {
    const result = await this.db.fundraiser.updateMany({
      where: { id, status: { in: ["ACTIVE", "PAUSED"] } },
      data: { status, updatedAt: now },
    });
    if (!result.count) {
      const exists = await this.db.fundraiser.findUnique({ where: { id }, select: { id: true } });
      return exists ? { kind: "INVALID_STATUS" } : { kind: "NOT_FOUND" };
    }
    const fundraiser = await this.getById(id);
    return fundraiser ? { kind: "UPDATED", fundraiser } : { kind: "NOT_FOUND" };
  }

  async createContribution(
    input: FundraiserContributionCreateInput & {
      fundraiserId: string;
      supporterUserId: string;
      currency: CashCurrency;
      now: Date;
    },
  ): Promise<FundraiserContributionCreateResult> {
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Fundraiser" WHERE "id" = ${input.fundraiserId} FOR UPDATE`;
        const fundraiser = await tx.fundraiser.findUnique({
          where: { id: input.fundraiserId },
          select: { status: true, deadline: true, cryptoDestination: { select: { id: true } } },
        });
        if (!fundraiser) return { kind: "NOT_FOUND" as const };
        if (
          fundraiser.status !== "ACTIVE" ||
          (fundraiser.deadline && fundraiser.deadline <= input.now)
        ) {
          return { kind: "NOT_OPEN" as const };
        }
        if (input.method === "CRYPTO" && !fundraiser.cryptoDestination) {
          return { kind: "CRYPTO_UNAVAILABLE" as const };
        }
        const existing = await tx.fundraiserContribution.findUnique({
          where: {
            fundraiserId_supporterUserId_idempotencyKey: {
              fundraiserId: input.fundraiserId,
              supporterUserId: input.supporterUserId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: contributionSelect,
        });
        if (existing) return { kind: "EXISTING" as const, contribution: contribution(existing) };
        const created = await tx.fundraiserContribution.create({
          data: {
            fundraiserId: input.fundraiserId,
            supporterUserId: input.supporterUserId,
            amountMinor: input.amountMinor,
            currency: input.currency,
            method: input.method,
            visibility: input.visibility,
            idempotencyKey: input.idempotencyKey,
            cryptoReference: input.method === "CRYPTO" ? (input.cryptoReference ?? null) : null,
            createdAt: input.now,
            updatedAt: input.now,
          },
          select: contributionSelect,
        });
        await tx.fundraiserContributionEvent.create({
          data: {
            contributionId: created.id,
            actorUserId: input.supporterUserId,
            eventType: "CREATED",
            fromStatus: null,
            toStatus: "PENDING",
            createdAt: input.now,
          },
          select: { id: true },
        });
        const withEvents = await tx.fundraiserContribution.findUniqueOrThrow({
          where: { id: created.id },
          select: contributionSelect,
        });
        return { kind: "CREATED" as const, contribution: contribution(withEvents) };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const existing = await this.db.fundraiserContribution.findUnique({
          where: {
            fundraiserId_supporterUserId_idempotencyKey: {
              fundraiserId: input.fundraiserId,
              supporterUserId: input.supporterUserId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: contributionSelect,
        });
        if (existing) return { kind: "EXISTING", contribution: contribution(existing) };
      }
      throw error;
    }
  }

  async listContributions(fundraiserId: string): Promise<readonly FundraiserContributionRecord[]> {
    const rows = await this.db.fundraiserContribution.findMany({
      where: { fundraiserId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: contributionSelect,
    });
    return rows.map(contribution);
  }

  async listConfirmedContributions(
    fundraiserId: string,
  ): Promise<readonly FundraiserContributionRecord[]> {
    const rows = await this.db.fundraiserContribution.findMany({
      where: { fundraiserId, status: "CONFIRMED" },
      orderBy: [{ confirmedAt: "desc" }, { id: "desc" }],
      select: contributionSelect,
    });
    return rows.map(contribution);
  }

  async listContributionsBySupporter(
    fundraiserId: string,
    supporterUserId: string,
  ): Promise<readonly FundraiserContributionRecord[]> {
    const rows = await this.db.fundraiserContribution.findMany({
      where: { fundraiserId, supporterUserId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: contributionSelect,
    });
    return rows.map(contribution);
  }

  async transitionContribution(
    id: string,
    actorUserId: string,
    toStatus: "CONFIRMED" | "VOIDED",
    reason: string,
    now: Date,
  ): Promise<FundraiserContributionTransitionResult> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "FundraiserContribution" WHERE "id" = ${id} FOR UPDATE`;
      const current = await tx.fundraiserContribution.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!current) return { kind: "NOT_FOUND" as const };
      if (
        (toStatus === "CONFIRMED" && current.status !== "PENDING") ||
        (toStatus === "VOIDED" && current.status === "VOIDED")
      ) {
        return { kind: "INVALID_STATUS" as const };
      }
      await tx.fundraiserContribution.update({
        where: { id },
        data: {
          status: toStatus,
          updatedAt: now,
          ...(toStatus === "CONFIRMED" ? { confirmedAt: now } : { voidedAt: now }),
        },
        select: { status: true },
      });
      await tx.fundraiserContributionEvent.create({
        data: {
          contributionId: id,
          actorUserId,
          eventType: toStatus,
          fromStatus: current.status,
          toStatus,
          reason,
          createdAt: now,
        },
        select: { id: true },
      });
      const row = await tx.fundraiserContribution.findUniqueOrThrow({
        where: { id },
        select: contributionSelect,
      });
      return { kind: "UPDATED", contribution: contribution(row) };
    });
  }

  async createUpdate(
    fundraiserId: string,
    authorUserId: string,
    input: { title: string; body: string },
    now: Date,
  ): Promise<FundraiserUpdateRecord> {
    return update(
      await this.db.fundraiserUpdate.create({
        data: { fundraiserId, authorUserId, ...input, createdAt: now },
        select: updateSelect,
      }),
    );
  }

  async listUpdates(fundraiserId: string): Promise<readonly FundraiserUpdateRecord[]> {
    return (
      await this.db.fundraiserUpdate.findMany({
        where: { fundraiserId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: updateSelect,
      })
    ).map(update);
  }

  async expireDue(now: Date): Promise<number> {
    const result = await this.db.fundraiser.updateMany({
      where: { status: "ACTIVE", deadline: { lte: now } },
      data: { status: "EXPIRED", updatedAt: now },
    });
    return result.count;
  }

  async reserveCoverUpload(
    mediaId: string,
    fundraiserId: string,
    objectKey: string,
    expiresAt: Date,
  ): Promise<"RESERVED" | "NOT_FOUND" | "UPLOAD_IN_PROGRESS"> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Fundraiser" WHERE "id" = ${fundraiserId} FOR UPDATE`;
      const exists = await tx.fundraiser.findUnique({
        where: { id: fundraiserId },
        select: { id: true },
      });
      if (!exists) return "NOT_FOUND";
      const pending = await tx.outboxEvent.findFirst({
        where: {
          topic: FUNDRAISER_COVER_RECONCILE_TOPIC,
          aggregateId: fundraiserId,
          status: { in: ["PENDING", "PROCESSING"] },
        },
        select: { id: true },
      });
      if (pending) return "UPLOAD_IN_PROGRESS";
      await tx.outboxEvent.create({
        data: {
          id: mediaId,
          topic: FUNDRAISER_COVER_RECONCILE_TOPIC,
          aggregateType: "FundraiserMedia",
          aggregateId: fundraiserId,
          payload: { fundraiserId, mediaId, objectKey },
          availableAt: expiresAt,
        },
        select: { id: true },
      });
      return "RESERVED";
    });
  }

  async finishCoverUpload(input: {
    mediaId: string;
    fundraiserId: string;
    objectKey: string;
    contentType: string;
    sizeBytes: number;
    now: Date;
  }): Promise<FundraiserCoverRecord> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Fundraiser" WHERE "id" = ${input.fundraiserId} FOR UPDATE`;
      const intent = await tx.outboxEvent.findUnique({ where: { id: input.mediaId } });
      if (
        !intent ||
        intent.topic !== FUNDRAISER_COVER_RECONCILE_TOPIC ||
        intent.status !== "PENDING" ||
        intent.aggregateId !== input.fundraiserId
      ) {
        throw new Error("Fundraiser cover upload intent expired");
      }
      const payload = fundraiserCoverCleanupPayloadSchema.parse(intent.payload);
      if (
        payload.fundraiserId !== input.fundraiserId ||
        payload.mediaId !== input.mediaId ||
        payload.objectKey !== input.objectKey
      ) {
        throw new Error("Fundraiser cover upload intent does not match the stored object");
      }
      const deleted = await tx.outboxEvent.deleteMany({
        where: { id: input.mediaId, topic: FUNDRAISER_COVER_RECONCILE_TOPIC, status: "PENDING" },
      });
      if (deleted.count !== 1) throw new Error("Fundraiser cover upload intent expired");
      const previous = await tx.fundraiserMedia.findUnique({
        where: { fundraiserId: input.fundraiserId },
        select: coverSelect,
      });
      const saved = previous
        ? await tx.fundraiserMedia.update({
            where: { fundraiserId: input.fundraiserId },
            data: {
              id: input.mediaId,
              objectKey: input.objectKey,
              contentType: input.contentType,
              sizeBytes: input.sizeBytes,
              updatedAt: input.now,
            },
            select: coverSelect,
          })
        : await tx.fundraiserMedia.create({
            data: {
              id: input.mediaId,
              fundraiserId: input.fundraiserId,
              objectKey: input.objectKey,
              contentType: input.contentType,
              sizeBytes: input.sizeBytes,
              createdAt: input.now,
              updatedAt: input.now,
            },
            select: coverSelect,
          });
      if (previous) {
        const cleanupId = randomUUID();
        await tx.outboxEvent.create({
          data: {
            id: cleanupId,
            topic: FUNDRAISER_COVER_RECONCILE_TOPIC,
            aggregateType: "FundraiserMedia",
            aggregateId: input.fundraiserId,
            payload: {
              fundraiserId: input.fundraiserId,
              mediaId: previous.id,
              objectKey: previous.objectKey,
            },
            availableAt: input.now,
          },
          select: { id: true },
        });
      }
      return saved;
    });
  }

  async removeCover(fundraiserId: string, now: Date): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Fundraiser" WHERE "id" = ${fundraiserId} FOR UPDATE`;
      const previous = await tx.fundraiserMedia.findUnique({
        where: { fundraiserId },
        select: coverSelect,
      });
      if (!previous) return false;
      await tx.fundraiserMedia.delete({ where: { fundraiserId } });
      await tx.outboxEvent.create({
        data: {
          id: randomUUID(),
          topic: FUNDRAISER_COVER_RECONCILE_TOPIC,
          aggregateType: "FundraiserMedia",
          aggregateId: fundraiserId,
          payload: { fundraiserId, mediaId: previous.id, objectKey: previous.objectKey },
          availableAt: now,
        },
        select: { id: true },
      });
      return true;
    });
  }

  async getCover(fundraiserId: string): Promise<FundraiserCoverRecord | null> {
    return this.db.fundraiserMedia.findUnique({ where: { fundraiserId }, select: coverSelect });
  }

  async memberContext(userId: string): Promise<FundraiserVisibilityContext> {
    const [communities, teams, athletesCommunities] = await Promise.all([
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
      communityIds: communities.map((row) => row.communityId),
      teamIds: teams.map((row) => row.teamId),
      athletesCommunityIds: athletesCommunities.map((row) => row.athletesCommunityId),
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
    return rows.some((row) => row.role === "COACH")
      ? ("COACH" as const)
      : rows.some((row) => row.role === "ASSISTANT")
        ? ("ASSISTANT" as const)
        : null;
  }

  async athletesRole(athletesCommunityId: string, userId: string) {
    const row = await this.db.athletesMembership.findFirst({
      where: { athletesCommunityId, userId, leftAt: null, athletesCommunity: { status: "ACTIVE" } },
      select: { role: true },
    });
    return row?.role ?? null;
  }

  private async page(
    where: Prisma.FundraiserWhereInput,
    input: FundraiserListQuery & { readonly discoveryAt?: Date },
  ): Promise<FundraiserPage> {
    const rows = await this.db.fundraiser.findMany({
      where: { ...where, ...(input.cursor ? { id: { lt: input.cursor } } : {}) },
      take: input.limit + 1,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: campaignSelect,
    });
    const pageRows = rows.slice(0, input.limit);
    const totals = await this.totals(pageRows.map((row) => row.id));
    return {
      items: pageRows.map((row) => {
        const total = totals.get(row.id) ?? { raisedAmountMinor: 0, supporterCount: 0 };
        return campaign(row, total.raisedAmountMinor, total.supporterCount);
      }),
      nextCursor: rows.length > input.limit ? (pageRows.at(-1)?.id ?? null) : null,
    };
  }

  private async withTotals(row: CampaignRow): Promise<FundraiserRecord> {
    const totals = await this.totals([row.id]);
    const total = totals.get(row.id) ?? { raisedAmountMinor: 0, supporterCount: 0 };
    return campaign(row, total.raisedAmountMinor, total.supporterCount);
  }

  private async totals(fundraiserIds: readonly string[]) {
    const totals = new Map<string, { raisedAmountMinor: number; supporterCount: number }>();
    if (!fundraiserIds.length) return totals;
    const rows = await this.db.fundraiserContribution.groupBy({
      by: ["fundraiserId", "supporterUserId"],
      where: { fundraiserId: { in: [...fundraiserIds] }, status: "CONFIRMED" },
      _sum: { amountMinor: true },
    });
    for (const row of rows) {
      const current = totals.get(row.fundraiserId) ?? { raisedAmountMinor: 0, supporterCount: 0 };
      current.raisedAmountMinor += row._sum.amountMinor ?? 0;
      current.supporterCount += 1;
      totals.set(row.fundraiserId, current);
    }
    return totals;
  }
}
