import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAvatarRepository } from "../apps/api/src/modules/identity/infrastructure/prisma-avatar.repository.js";
import { PrismaIdentityRepository } from "../apps/api/src/modules/identity/infrastructure/prisma-identity.repository.js";
import { publicTeamWhere } from "../apps/api/src/modules/teams/infrastructure/public-team-visibility.js";

const db = getDatabaseClient();

test("Identity atomically adopts and retires a managed avatar while preserving external URLs", async () => {
  const user = await db.user.create({
    data: {
      presentation: {
        create: {
          username: `avatar_${randomUUID().replaceAll("-", "")}`,
          displayName: "Avatar Owner",
          photoUrl: "https://example.com/old.png",
        },
      },
    },
  });
  const avatars = new PrismaAvatarRepository(db);
  const identity = new PrismaIdentityRepository(db, publicTeamWhere());
  const mediaId = randomUUID();
  const objectKey = `staging/media/v1/profile-avatar/${user.id}/${mediaId}/master.webp`;
  try {
    await avatars.prepare({
      userId: user.id,
      mediaId,
      objectKey,
      contentType: "image/webp",
      sizeBytes: 10,
    });
    const intent = await db.outboxEvent.findUniqueOrThrow({ where: { id: mediaId } });
    assert.equal(intent.status, "PENDING");
    await avatars.adopt({
      userId: user.id,
      mediaId,
      objectKey,
      contentType: "image/webp",
      sizeBytes: 10,
    });
    const managed = await db.userPresentation.findUniqueOrThrow({ where: { userId: user.id } });
    assert.equal(managed.avatarMediaId, mediaId);
    assert.equal(managed.photoUrl, `/api/public/v1/profiles/avatar/${user.id}/${mediaId}`);
    assert.equal(await db.outboxEvent.findUnique({ where: { id: mediaId } }), null);
    await identity.updatePresentation(user.id, {
      username: managed.username,
      displayName: managed.displayName,
      photoUrl: "https://example.com/new.png",
      bio: null,
    });
    const external = await db.userPresentation.findUniqueOrThrow({ where: { userId: user.id } });
    assert.equal(external.photoUrl, "https://example.com/new.png");
    assert.equal(external.avatarMediaId, null);
    const cleanup = await db.outboxEvent.findUniqueOrThrow({ where: { id: mediaId } });
    assert.equal(cleanup.topic, "profile.avatar.reconcile");
    assert.deepEqual(cleanup.payload, { userId: user.id, mediaId, objectKey });
  } finally {
    await db.outboxEvent.deleteMany({ where: { aggregateId: user.id } });
    await db.user.delete({ where: { id: user.id } });
  }
});
