import type { Prisma, PrismaClient } from "@hooma/database";
import {
  PROFILE_AVATAR_RECONCILE_TOPIC,
  profileAvatarCleanupPayloadSchema,
} from "@hooma/contracts/profile";
import type { AvatarDescriptor, AvatarRepository } from "../application/avatar.repository.js";
import { AvatarError } from "../domain/avatar-error.js";

export function avatarContentPath(userId: string, mediaId: string): string {
  return `/api/public/v1/profiles/avatar/${encodeURIComponent(userId)}/${encodeURIComponent(mediaId)}`;
}

export async function replaceProfilePhoto(
  tx: Prisma.TransactionClient,
  userId: string,
  photoUrl: string | null,
): Promise<void> {
  await tx.$queryRaw`SELECT "userId" FROM "UserPresentation" WHERE "userId" = ${userId} FOR UPDATE`;
  const current = await tx.userPresentation.findUniqueOrThrow({
    where: { userId },
    select: { photoUrl: true, avatarMediaId: true, avatarObjectKey: true },
  });
  if (photoUrl?.startsWith("/api/public/v1/profiles/avatar/") && photoUrl !== current.photoUrl) {
    throw new AvatarError(
      409,
      "AVATAR_CHANGED",
      "Profile photo changed. Reload your profile and try again",
    );
  }
  if (photoUrl === current.photoUrl) return;
  await tx.userPresentation.update({
    where: { userId },
    data: {
      photoUrl,
      avatarMediaId: null,
      avatarObjectKey: null,
      avatarContentType: null,
      avatarSizeBytes: null,
    },
  });
  if (current.avatarMediaId && current.avatarObjectKey) {
    await tx.outboxEvent.create({
      data: {
        id: current.avatarMediaId,
        topic: PROFILE_AVATAR_RECONCILE_TOPIC,
        aggregateType: "UserPresentation",
        aggregateId: userId,
        payload: { userId, mediaId: current.avatarMediaId, objectKey: current.avatarObjectKey },
      },
    });
  }
}

export class PrismaAvatarRepository implements AvatarRepository {
  constructor(private readonly db: PrismaClient) {}

  async prepare(input: AvatarDescriptor): Promise<void> {
    await this.db.outboxEvent.create({
      data: {
        id: input.mediaId,
        topic: PROFILE_AVATAR_RECONCILE_TOPIC,
        aggregateType: "UserPresentation",
        aggregateId: input.userId,
        payload: { userId: input.userId, mediaId: input.mediaId, objectKey: input.objectKey },
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
  }

  async adopt(input: AvatarDescriptor): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "userId" FROM "UserPresentation" WHERE "userId" = ${input.userId} FOR UPDATE`;
      const current = await tx.userPresentation.findUniqueOrThrow({
        where: { userId: input.userId },
        select: { avatarMediaId: true, avatarObjectKey: true },
      });
      const now = new Date();
      const intent = await tx.outboxEvent.findUnique({ where: { id: input.mediaId } });
      if (
        !intent ||
        intent.topic !== PROFILE_AVATAR_RECONCILE_TOPIC ||
        intent.aggregateId !== input.userId ||
        intent.aggregateType !== "UserPresentation" ||
        intent.status !== "PENDING" ||
        intent.claimedAt !== null ||
        intent.availableAt <= now
      ) {
        throw new Error("Avatar upload intent is missing or expired");
      }
      const payload = profileAvatarCleanupPayloadSchema.parse(intent.payload);
      if (
        payload.userId !== input.userId ||
        payload.mediaId !== input.mediaId ||
        payload.objectKey !== input.objectKey
      )
        throw new Error("Avatar upload intent differs");
      const consumed = await tx.outboxEvent.deleteMany({
        where: { id: input.mediaId, status: "PENDING", claimedAt: null, availableAt: { gt: now } },
      });
      if (consumed.count !== 1) throw new Error("Avatar upload was already claimed");
      await tx.userPresentation.update({
        where: { userId: input.userId },
        data: {
          photoUrl: avatarContentPath(input.userId, input.mediaId),
          avatarMediaId: input.mediaId,
          avatarObjectKey: input.objectKey,
          avatarContentType: input.contentType,
          avatarSizeBytes: input.sizeBytes,
        },
      });
      if (current.avatarMediaId && current.avatarObjectKey) {
        await tx.outboxEvent.create({
          data: {
            id: current.avatarMediaId,
            topic: PROFILE_AVATAR_RECONCILE_TOPIC,
            aggregateType: "UserPresentation",
            aggregateId: input.userId,
            payload: {
              userId: input.userId,
              mediaId: current.avatarMediaId,
              objectKey: current.avatarObjectKey,
            },
          },
        });
      }
    });
  }

  async current(userId: string, mediaId: string): Promise<AvatarDescriptor | null> {
    const row = await this.db.userPresentation.findUnique({
      where: { userId },
      select: {
        avatarMediaId: true,
        avatarObjectKey: true,
        avatarContentType: true,
        avatarSizeBytes: true,
      },
    });
    if (
      row?.avatarMediaId !== mediaId ||
      !row.avatarObjectKey ||
      row.avatarContentType !== "image/webp" ||
      !row.avatarSizeBytes
    )
      return null;
    return {
      userId,
      mediaId,
      objectKey: row.avatarObjectKey,
      contentType: "image/webp",
      sizeBytes: row.avatarSizeBytes,
    };
  }
}
