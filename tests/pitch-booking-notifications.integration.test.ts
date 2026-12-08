import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Prisma, getDatabaseClient } from "@hooma/database";
import { UserNotificationService } from "../apps/api/src/modules/notifications/application/user-notification.service.js";
import { PrismaUserNotificationRepository } from "../apps/api/src/modules/notifications/infrastructure/prisma-user-notification.repository.js";

const db = getDatabaseClient();

test("notification migration preserves legacy contexts and booking notices appear in list and unread total", async () => {
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const schema = `notification_migration_${suffix}`;
  const migration = await readFile(
    new URL(
      "../packages/database/prisma/migrations/20261130213000_user_notification_context/migration.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const legacyContexts = [
    "COMMUNITY",
    "EVENT",
    "ATHLETES",
    "TEAM",
    "RIDE",
    "ULTRAS",
    "GAMER_SQUAD",
    "GAMER_DIRECT",
    "USER_DIRECT",
  ];

  // Exercise the migration's exact cast with populated legacy rows in an isolated schema.
  await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  try {
    const migrated = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
      await tx.$executeRawUnsafe(
        `CREATE TYPE "WhistleContextType" AS ENUM (${legacyContexts.map((value) => `'${value}'`).join(", ")})`,
      );
      await tx.$executeRawUnsafe(
        `CREATE TYPE "UserNotificationType" AS ENUM ('DIRECT_USER_WHISTLE', 'RIDE_WHISTLE', 'MODERATION_YELLOW_CARD', 'PASSWORD_RECOVERY')`,
      );
      await tx.$executeRawUnsafe(
        `CREATE TABLE "UserNotification" ("id" text PRIMARY KEY, "contextType" "WhistleContextType" NOT NULL)`,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "UserNotification" VALUES ('legacy-team', 'TEAM'), ('legacy-ride', 'RIDE')`,
      );
      for (const statement of migration.split(";").filter((part) => part.trim())) {
        await tx.$executeRawUnsafe(statement);
      }
      const rows = await tx.$queryRaw<Array<{ id: string; contextType: string }>>(
        Prisma.sql`SELECT "id", "contextType"::text AS "contextType" FROM "UserNotification" ORDER BY "id"`,
      );
      return rows;
    });
    assert.deepEqual(migrated, [
      { id: "legacy-ride", contextType: "RIDE" },
      { id: "legacy-team", contextType: "TEAM" },
    ]);
  } finally {
    await db.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  }

  const [recipient, actor] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const service = new UserNotificationService(new PrismaUserNotificationRepository(db));
  const now = new Date();
  try {
    await service.notifyWhistle({
      recipientUserId: recipient.id,
      actorUserId: actor.id,
      contextType: "RIDE",
      contextId: "ride-context",
      whistleId: `whistle-${suffix}`,
      createdAt: now,
    });
    await service.notifyWhistle({
      recipientUserId: recipient.id,
      actorUserId: actor.id,
      contextType: "RIDE",
      contextId: "expired-ride-context",
      whistleId: `expired-whistle-${suffix}`,
      createdAt: new Date(now.getTime() - 24 * 60 * 60 * 1000),
    });
    await service.notifyModerationSanction({
      recipientUserId: recipient.id,
      actorUserId: actor.id,
      sanctionId: `sanction-${suffix}`,
      actionType: "YELLOW_CARD_WARNING",
      strikeNumber: 1,
      expiresAt: null,
      createdAt: new Date("2026-11-30T10:01:00.000Z"),
    });
    await service.notifyPasswordRecovery({
      recipientUserId: recipient.id,
      createdAt: new Date(now.getTime() - 60_000),
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    });
    await service.notifyPitchBooking({
      recipientUserId: recipient.id,
      actorUserId: actor.id,
      bookingId: `booking_${suffix}`,
      type: "PITCH_BOOKING_CREATED",
      createdAt: new Date("2026-11-30T10:03:00.000Z"),
    });

    const page = await service.listForRecipient(recipient.id);
    assert.equal(page.unreadCount, 4);
    assert.equal(page.items.length, 4);
    const booking = page.items.find((item) => item.type === "PITCH_BOOKING_CREATED");
    assert.equal(booking?.actionHref, `/pitch/bookings/booking_${suffix}`);
    assert.ok(page.items.some((item) => item.type === "RIDE_WHISTLE"));
    assert.ok(page.items.some((item) => item.type === "MODERATION_YELLOW_CARD"));
    assert.ok(page.items.some((item) => item.type === "PASSWORD_RECOVERY"));
  } finally {
    await db.userNotification.deleteMany({ where: { recipientUserId: recipient.id } });
    await db.user.deleteMany({ where: { id: { in: [recipient.id, actor.id] } } });
  }
});
