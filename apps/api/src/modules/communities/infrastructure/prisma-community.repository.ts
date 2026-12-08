import type { Prisma, PrismaClient } from "@hooma/database";
import {
  COMMUNITY_IDENTITY_MEDIA_RECONCILE_TOPIC,
  communityIdentityMediaCleanupPayloadSchema,
} from "@hooma/contracts/communities";
import type {
  CommunityIdentityAdoption,
  CommunityIdentityUploadIntent,
  CommunityIdentitySlot,
  CommunityIdentityMediaRepository,
} from "../application/community-identity-media.repository.js";

import type {
  CommunityCreateRecordInput,
  CommunityRepository,
  CommunityUpdateRecordInput,
} from "../application/community.repository.js";

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 70) || "hooma"
  );
}

function communityUpdateData(
  input: CommunityUpdateRecordInput,
): Prisma.CommunityUncheckedUpdateInput {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.houma !== undefined ? { houma: input.houma } : {}),
    ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
    ...(input.logoUrl !== undefined
      ? { logoMediaId: null, logoObjectKey: null, logoContentType: null, logoSizeBytes: null }
      : {}),
    ...(input.bannerUrl !== undefined ? { bannerUrl: input.bannerUrl } : {}),
    ...(input.bannerUrl !== undefined
      ? {
          bannerMediaId: null,
          bannerObjectKey: null,
          bannerContentType: null,
          bannerSizeBytes: null,
        }
      : {}),
    ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
    ...(input.joinPolicy !== undefined ? { joinPolicy: input.joinPolicy } : {}),
  };
}

function managedCommunityIdentityPath(communityId: string, slot: CommunityIdentitySlot): string {
  return `/api/public/v1/communities/${encodeURIComponent(communityId)}/identity/${slot}/content`;
}

function publicIdentityUrls(row: {
  readonly id: string;
  readonly logoUrl: string | null;
  readonly bannerUrl: string | null;
  readonly logoMediaId: string | null;
  readonly bannerMediaId: string | null;
}) {
  return {
    logoUrl: row.logoMediaId ? managedCommunityIdentityPath(row.id, "logo") : row.logoUrl,
    bannerUrl: row.bannerMediaId ? managedCommunityIdentityPath(row.id, "banner") : row.bannerUrl,
  };
}

const COMMUNITY_PRIVATE_MEDIA_FIELDS = new Set([
  "logoMediaId",
  "logoObjectKey",
  "logoContentType",
  "logoSizeBytes",
  "bannerMediaId",
  "bannerObjectKey",
  "bannerContentType",
  "bannerSizeBytes",
]);

function publicCommunityView<
  T extends {
    readonly id: string;
    readonly logoUrl: string | null;
    readonly bannerUrl: string | null;
    readonly logoMediaId: string | null;
    readonly bannerMediaId: string | null;
  },
>(row: T) {
  const publicRecord = Object.fromEntries(
    Object.entries(row).filter(([key]) => !COMMUNITY_PRIVATE_MEDIA_FIELDS.has(key)),
  ) as Omit<
    T,
    | "logoMediaId"
    | "logoObjectKey"
    | "logoContentType"
    | "logoSizeBytes"
    | "bannerMediaId"
    | "bannerObjectKey"
    | "bannerContentType"
    | "bannerSizeBytes"
  >;
  return { ...publicRecord, ...publicIdentityUrls(row) };
}

const joinRequestSelect = {
  id: true,
  communityId: true,
  userId: true,
  status: true,
  requestedAt: true,
  resolvedAt: true,
} satisfies Prisma.CommunityJoinRequestSelect;

export class PrismaCommunityRepository
  implements CommunityRepository, CommunityIdentityMediaRepository
{
  constructor(private readonly db: PrismaClient) {}

  async prepareIdentityUpload(input: CommunityIdentityUploadIntent): Promise<void> {
    await this.db.outboxEvent.create({
      data: {
        id: input.mediaId,
        topic: COMMUNITY_IDENTITY_MEDIA_RECONCILE_TOPIC,
        aggregateType: "CommunityIdentityMedia",
        aggregateId: input.communityId,
        payload: {
          communityId: input.communityId,
          mediaId: input.mediaId,
          slot: input.slot,
          objectKey: input.objectKey,
        },
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
  }

  async adoptPreparedIdentity(input: CommunityIdentityAdoption): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Community" WHERE "id" = ${input.communityId} FOR UPDATE
      `;
      if (locked.length !== 1) throw new Error("HOOMA community no longer exists");
      const now = new Date();
      const intent = await tx.outboxEvent.findUnique({ where: { id: input.mediaId } });
      if (
        !intent ||
        intent.topic !== COMMUNITY_IDENTITY_MEDIA_RECONCILE_TOPIC ||
        intent.aggregateType !== "CommunityIdentityMedia" ||
        intent.aggregateId !== input.communityId ||
        intent.status !== "PENDING" ||
        intent.claimedAt !== null ||
        intent.availableAt <= now
      ) {
        throw new Error("HOOMA identity upload preparation is missing or expired");
      }
      const payload = communityIdentityMediaCleanupPayloadSchema.parse(intent.payload);
      if (
        payload.communityId !== input.communityId ||
        payload.mediaId !== input.mediaId ||
        payload.slot !== input.slot ||
        payload.objectKey !== input.objectKey
      ) {
        throw new Error("HOOMA identity upload prepared key does not match");
      }
      const current = await tx.community.findUniqueOrThrow({
        where: { id: input.communityId },
        select: {
          logoMediaId: true,
          logoObjectKey: true,
          bannerMediaId: true,
          bannerObjectKey: true,
        },
      });
      const consumed = await tx.outboxEvent.deleteMany({
        where: {
          id: input.mediaId,
          topic: COMMUNITY_IDENTITY_MEDIA_RECONCILE_TOPIC,
          aggregateId: input.communityId,
          status: "PENDING",
          claimedAt: null,
          availableAt: { gt: now },
        },
      });
      if (consumed.count !== 1) throw new Error("HOOMA identity upload was already claimed");
      const newMedia = {
        ...(input.slot === "logo"
          ? {
              logoUrl: null,
              logoMediaId: input.mediaId,
              logoObjectKey: input.objectKey,
              logoContentType: input.contentType,
              logoSizeBytes: input.sizeBytes,
            }
          : {
              bannerUrl: null,
              bannerMediaId: input.mediaId,
              bannerObjectKey: input.objectKey,
              bannerContentType: input.contentType,
              bannerSizeBytes: input.sizeBytes,
            }),
      };
      await tx.community.update({ where: { id: input.communityId }, data: newMedia });
      const oldMediaId = input.slot === "logo" ? current.logoMediaId : current.bannerMediaId;
      const oldObjectKey = input.slot === "logo" ? current.logoObjectKey : current.bannerObjectKey;
      if (oldMediaId && oldObjectKey && oldMediaId !== input.mediaId) {
        await tx.outboxEvent.create({
          data: {
            id: oldMediaId,
            topic: COMMUNITY_IDENTITY_MEDIA_RECONCILE_TOPIC,
            aggregateType: "CommunityIdentityMedia",
            aggregateId: input.communityId,
            payload: {
              communityId: input.communityId,
              mediaId: oldMediaId,
              slot: input.slot,
              objectKey: oldObjectKey,
            },
          },
        });
      }
    });
  }

  async listPublic(limit: number, cursor?: string) {
    const rows = await this.db.community.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        city: true,
        houma: true,
        logoUrl: true,
        bannerUrl: true,
        logoMediaId: true,
        bannerMediaId: true,
        visibility: true,
        createdAt: true,
      },
    });
    return {
      items: rows.slice(0, limit).map(publicCommunityView),
      nextCursor: rows.length > limit ? (rows[limit - 1]?.id ?? null) : null,
    };
  }

  async getPublic(id: string) {
    const row = await this.db.community.findFirst({
      where: { id, status: "ACTIVE" },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        city: true,
        houma: true,
        logoUrl: true,
        bannerUrl: true,
        logoMediaId: true,
        bannerMediaId: true,
        visibility: true,
        _count: {
          select: {
            teams: { where: { status: "ACTIVE" } },
            memberships: { where: { leftAt: null } },
          },
        },
      },
    });
    if (!row) return null;
    return publicCommunityView(row);
  }

  async readPublicIdentityMedia(communityId: string, slot: CommunityIdentitySlot) {
    const row = await this.db.community.findFirst({
      where: { id: communityId, status: "ACTIVE" },
      select: {
        logoUrl: true,
        logoMediaId: true,
        logoObjectKey: true,
        logoContentType: true,
        logoSizeBytes: true,
        bannerUrl: true,
        bannerMediaId: true,
        bannerObjectKey: true,
        bannerContentType: true,
        bannerSizeBytes: true,
      },
    });
    if (!row) return null;
    const mediaId = slot === "logo" ? row.logoMediaId : row.bannerMediaId;
    const objectKey = slot === "logo" ? row.logoObjectKey : row.bannerObjectKey;
    const contentType = slot === "logo" ? row.logoContentType : row.bannerContentType;
    const sizeBytes = slot === "logo" ? row.logoSizeBytes : row.bannerSizeBytes;
    const externalUrl = slot === "logo" ? row.logoUrl : row.bannerUrl;
    if (externalUrl !== null || !mediaId || !objectKey || contentType !== "image/webp") {
      return null;
    }
    if (!sizeBytes || sizeBytes <= 0) return null;
    return { mediaId, objectKey, contentType: "image/webp" as const, sizeBytes };
  }

  async create(userId: string, input: CommunityCreateRecordInput) {
    const base = slugify(input.name);
    let slug = base;
    let suffix = 1;
    while (await this.db.community.findUnique({ where: { slug }, select: { id: true } }))
      slug = `${base}-${suffix++}`;
    return this.db.$transaction(async (tx) => {
      const community = await tx.community.create({
        data: {
          name: input.name,
          visibility: input.visibility,
          joinPolicy: input.joinPolicy,
          slug,
          createdByUserId: userId,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.houma !== undefined ? { houma: input.houma } : {}),
          ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
          ...(input.bannerUrl !== undefined ? { bannerUrl: input.bannerUrl } : {}),
        },
      });
      await tx.communityMembership.create({
        data: { communityId: community.id, userId, role: "FOUNDER" },
      });
      return publicCommunityView(community);
    });
  }

  async lifecycle(communityId: string) {
    const community = await this.db.community.findUnique({
      where: { id: communityId },
      select: {
        createdByUserId: true,
        status: true,
        visibility: true,
        joinPolicy: true,
        teams: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
        events: { where: { status: "PUBLISHED" }, select: { id: true }, take: 1 },
      },
    });
    if (!community) return null;
    return {
      createdByUserId: community.createdByUserId,
      status: community.status,
      visibility: community.visibility,
      joinPolicy: community.joinPolicy,
      hasActiveTeam: community.teams.length > 0,
      hasPublishedEvent: community.events.length > 0,
    };
  }

  membershipPolicy(communityId: string) {
    return this.db.community.findUnique({
      where: { id: communityId },
      select: { status: true, visibility: true, joinPolicy: true },
    });
  }

  async update(communityId: string, input: CommunityUpdateRecordInput) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Community" WHERE "id" = ${communityId} FOR UPDATE`;
      const previous = await tx.community.findUniqueOrThrow({
        where: { id: communityId },
        select: {
          logoMediaId: true,
          logoObjectKey: true,
          bannerMediaId: true,
          bannerObjectKey: true,
        },
      });
      const community = await tx.community.update({
        where: { id: communityId },
        data: communityUpdateData(input),
      });
      for (const old of [
        input.logoUrl !== undefined
          ? { slot: "logo", mediaId: previous.logoMediaId, objectKey: previous.logoObjectKey }
          : null,
        input.bannerUrl !== undefined
          ? { slot: "banner", mediaId: previous.bannerMediaId, objectKey: previous.bannerObjectKey }
          : null,
      ] as const) {
        if (!old?.mediaId || !old.objectKey) continue;
        await tx.outboxEvent.create({
          data: {
            id: old.mediaId,
            topic: COMMUNITY_IDENTITY_MEDIA_RECONCILE_TOPIC,
            aggregateType: "CommunityIdentityMedia",
            aggregateId: communityId,
            payload: {
              communityId,
              mediaId: old.mediaId,
              slot: old.slot,
              objectKey: old.objectKey,
            },
          },
        });
      }
      if (input.joinPolicy === "OPEN") {
        const now = new Date();
        await tx.communityJoinRequest.updateMany({
          where: { communityId, status: "PENDING" },
          data: { status: "CANCELLED", resolvedAt: now, resolvedByUserId: null },
        });
      }
      return publicCommunityView(community);
    });
  }

  async archive(communityId: string): Promise<void> {
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      await tx.community.update({ where: { id: communityId }, data: { status: "ARCHIVED" } });
      await tx.communityMembership.updateMany({
        where: { communityId, leftAt: null },
        data: { leftAt: now },
      });
      await tx.communityJoinRequest.updateMany({
        where: { communityId, status: "PENDING" },
        data: { status: "CANCELLED", resolvedAt: now },
      });
    });
  }

  async joinOpen(communityId: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const community = await tx.community.findFirst({
        where: { id: communityId, status: "ACTIVE", joinPolicy: "OPEN" },
        select: { id: true },
      });
      if (!community) return null;
      const existing = await tx.communityMembership.findUnique({
        where: { communityId_userId: { communityId, userId } },
        select: { role: true, leftAt: true },
      });
      let role = existing?.role ?? "MEMBER";
      if (!existing) {
        await tx.communityMembership.create({ data: { communityId, userId, role: "MEMBER" } });
        role = "MEMBER";
      } else if (existing.leftAt) {
        await tx.communityMembership.update({
          where: { communityId_userId: { communityId, userId } },
          data: { role: "MEMBER", leftAt: null, joinedAt: new Date() },
        });
        role = "MEMBER";
      }
      await tx.communityJoinRequest.updateMany({
        where: { communityId, userId, status: "PENDING" },
        data: { status: "APPROVED", resolvedAt: new Date(), resolvedByUserId: null },
      });
      return { role };
    });
  }

  async requestJoin(communityId: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const community = await tx.community.findFirst({
        where: { id: communityId, status: "ACTIVE", joinPolicy: "APPROVAL_REQUIRED" },
        select: { id: true },
      });
      if (!community) return null;

      const membership = await tx.communityMembership.findUnique({
        where: { communityId_userId: { communityId, userId } },
        select: { role: true, leftAt: true },
      });
      if (membership && !membership.leftAt) {
        return { kind: "MEMBERSHIP" as const, role: membership.role };
      }

      const existing = await tx.communityJoinRequest.findUnique({
        where: { communityId_userId: { communityId, userId } },
        select: joinRequestSelect,
      });
      if (existing?.status === "PENDING") {
        return { kind: "REQUEST" as const, request: existing };
      }

      const requestedAt = new Date();
      const request = await tx.communityJoinRequest.upsert({
        where: { communityId_userId: { communityId, userId } },
        create: { communityId, userId, requestedAt },
        update: {
          status: "PENDING",
          requestedAt,
          resolvedAt: null,
          resolvedByUserId: null,
        },
        select: joinRequestSelect,
      });
      return { kind: "REQUEST" as const, request };
    });
  }

  getJoinRequest(communityId: string, userId: string) {
    return this.db.communityJoinRequest.findUnique({
      where: { communityId_userId: { communityId, userId } },
      select: joinRequestSelect,
    });
  }

  listJoinRequests(communityId: string) {
    return this.db.communityJoinRequest
      .findMany({
        where: { communityId, status: "PENDING", community: { status: "ACTIVE" } },
        orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
        select: {
          ...joinRequestSelect,
          requester: {
            select: {
              presentation: { select: { displayName: true, username: true, photoUrl: true } },
            },
          },
        },
      })
      .then((rows) =>
        rows.map((row) => ({
          id: row.id,
          communityId: row.communityId,
          userId: row.userId,
          status: row.status,
          requestedAt: row.requestedAt,
          resolvedAt: row.resolvedAt,
          presentation: row.requester.presentation,
        })),
      );
  }

  async resolveJoinRequest(
    communityId: string,
    targetUserId: string,
    resolverUserId: string,
    decision: "APPROVE" | "DECLINE",
  ): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const now = new Date();
      const changed = await tx.communityJoinRequest.updateMany({
        where: { communityId, userId: targetUserId, status: "PENDING" },
        data: {
          status: decision === "APPROVE" ? "APPROVED" : "DECLINED",
          resolvedAt: now,
          resolvedByUserId: resolverUserId,
        },
      });
      if (!changed.count) return false;
      if (decision === "APPROVE") {
        await reactivateMembership(tx, communityId, targetUserId, now);
      }
      return true;
    });
  }

  async cancelJoinRequest(communityId: string, userId: string): Promise<boolean> {
    const changed = await this.db.communityJoinRequest.updateMany({
      where: { communityId, userId, status: "PENDING" },
      data: { status: "CANCELLED", resolvedAt: new Date(), resolvedByUserId: null },
    });
    return changed.count > 0;
  }

  async addMemberByUsername(communityId: string, username: string, resolverUserId: string) {
    return this.db.$transaction(async (tx) => {
      const community = await tx.community.findFirst({
        where: { id: communityId, status: "ACTIVE" },
        select: { id: true },
      });
      if (!community) return null;
      const presentation = await tx.userPresentation.findUnique({
        where: { username },
        select: { userId: true, username: true },
      });
      if (!presentation) return null;
      const now = new Date();
      await reactivateMembership(tx, communityId, presentation.userId, now);
      await tx.communityJoinRequest.updateMany({
        where: { communityId, userId: presentation.userId, status: "PENDING" },
        data: { status: "APPROVED", resolvedAt: now, resolvedByUserId: resolverUserId },
      });
      return presentation;
    });
  }

  async leave(communityId: string, userId: string): Promise<void> {
    await this.db.communityMembership.updateMany({
      where: { communityId, userId, leftAt: null, community: { status: "ACTIVE" } },
      data: { leftAt: new Date() },
    });
  }

  listMembers(communityId: string) {
    return this.db.communityMembership
      .findMany({
        where: { communityId, leftAt: null, community: { status: "ACTIVE" } },
        orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
        select: {
          userId: true,
          role: true,
          joinedAt: true,
          user: {
            select: {
              presentation: { select: { displayName: true, username: true, photoUrl: true } },
            },
          },
        },
      })
      .then((rows) =>
        rows.map((row) => ({
          userId: row.userId,
          role: row.role,
          joinedAt: row.joinedAt,
          presentation: row.user.presentation,
        })),
      );
  }

  async removeMember(communityId: string, targetUserId: string): Promise<void> {
    await this.db.communityMembership.updateMany({
      where: {
        communityId,
        userId: targetUserId,
        leftAt: null,
        community: { status: "ACTIVE" },
      },
      data: { leftAt: new Date() },
    });
  }

  async appointCoach(communityId: string, targetUserId: string): Promise<void> {
    await this.db.communityMembership.updateMany({
      where: {
        communityId,
        userId: targetUserId,
        role: "MEMBER",
        leftAt: null,
        community: { status: "ACTIVE" },
      },
      data: { role: "COACH" },
    });
  }

  async revokeCoach(communityId: string, targetUserId: string): Promise<void> {
    await this.db.communityMembership.updateMany({
      where: {
        communityId,
        userId: targetUserId,
        role: "COACH",
        leftAt: null,
        community: { status: "ACTIVE" },
      },
      data: { role: "MEMBER" },
    });
  }

  whistleContexts(userId: string, ids?: string[]) {
    return this.db.communityMembership.findMany({
      where: {
        ...(ids ? { communityId: { in: ids } } : {}),
        userId,
        leftAt: null,
        community: { status: "ACTIVE" },
      },
      select: { community: { select: { id: true, name: true } } },
    });
  }

  async managerRole(communityId: string, userId: string) {
    const membership = await this.db.communityMembership.findFirst({
      where: { communityId, userId, leftAt: null, community: { status: "ACTIVE" } },
      select: { role: true },
    });
    return membership?.role ?? null;
  }
}

async function reactivateMembership(
  tx: Prisma.TransactionClient,
  communityId: string,
  userId: string,
  joinedAt: Date,
): Promise<void> {
  const existing = await tx.communityMembership.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { leftAt: true },
  });
  if (!existing) {
    await tx.communityMembership.create({
      data: { communityId, userId, role: "MEMBER", joinedAt },
    });
    return;
  }
  if (existing.leftAt) {
    await tx.communityMembership.update({
      where: { communityId_userId: { communityId, userId } },
      data: { role: "MEMBER", leftAt: null, joinedAt },
    });
  }
}
