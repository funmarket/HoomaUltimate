import assert from "node:assert/strict";
import test from "node:test";
import { notificationActionHref } from "@hooma/contracts/notifications";
import { PITCH_APPLICATION_REVIEWED_TOPIC } from "@hooma/contracts/pitch";
import { getDatabaseClient } from "@hooma/database";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchModerationService } from "../apps/api/src/modules/pitch/application/pitch-moderation.service.js";
import { PrismaPitchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch.repository.js";
import { createPitchApplicationOutcomeNotificationHandler } from "../apps/worker/src/notifications/pitch-application-outcome-notification.js";

const db = getDatabaseClient();
const allowAdmin: PlatformAdminAccessPort = {
  async isPlatformAdmin() {
    return true;
  },
  async requirePlatformAdmin() {},
  async can() {
    return true;
  },
  async requireCapability() {},
};

async function deliver(placeId: string) {
  const handler = createPitchApplicationOutcomeNotificationHandler(db);
  const events = await db.outboxEvent.findMany({
    where: { topic: PITCH_APPLICATION_REVIEWED_TOPIC, aggregateId: placeId },
  });
  for (const event of events) {
    await handler({ id: event.id, topic: event.topic, payload: event.payload });
    await handler({ id: event.id, topic: event.topic, payload: event.payload });
  }
  return events;
}

test("Pitch review outcomes reach the applicant once through Global Notifications", async () => {
  const suffix = Date.now().toString(36);
  const [suggester, owner, admin] = await Promise.all([
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
    db.user.create({ data: {} }),
  ]);
  const userIds = [suggester.id, owner.id, admin.id];
  const moderation = new PitchModerationService(
    new PrismaPitchRepository(db, new PrismaAuditWriter(db)),
    allowAdmin,
  );
  const placeIds: string[] = [];
  const place = async (name: string, status: "PENDING" | "APPROVED", suggestedByUserId: string) => {
    const created = await db.place.create({
      data: {
        slug: `pitch-outcome-${name}-${suffix}`,
        name: `Outcome ${name} ${suffix}`,
        address: "1 Review Road",
        city: "Tunis",
        houma: "El Menzah",
        moderationStatus: status,
        suggestedByUserId,
      },
    });
    placeIds.push(created.id);
    return created;
  };

  try {
    // Initial suggestion approved -> suggester, public Pitch link.
    const approvedPlace = await place("approved", "PENDING", suggester.id);
    const capability = await db.placeCapability.create({
      data: {
        placeId: approvedPlace.id,
        kind: "PITCH",
        status: "PENDING",
        summary: "Suggested pitch.",
        hourlyRateMinor: 50_000,
        currency: "TND",
      },
    });
    await moderation.review(admin.id, "INITIAL_SUGGESTION", capability.id, {
      decision: "APPROVE",
      note: "Looks right",
    });
    await deliver(approvedPlace.id);
    const approved = await db.userNotification.findMany({
      where: { recipientUserId: suggester.id },
    });
    assert.equal(
      approved.length,
      1,
      "replaying the Outbox event must not duplicate the notification",
    );
    assert.equal(approved[0]!.type, "PITCH_APPLICATION_APPROVED");
    assert.equal(approved[0]!.contextType, "PITCH_APPLICATION");
    assert.equal(
      notificationActionHref(approved[0]!.type, approved[0]!.contextType, approved[0]!.contextId),
      `/pitch/${approvedPlace.id}`,
    );
    assert.equal(
      JSON.stringify(approved[0]).includes("Looks right"),
      false,
      "review note is not carried",
    );

    // Owner revision rejected -> applicant, Manage Pitch link.
    const revisionPlace = await place("revision", "APPROVED", owner.id);
    const application = await db.placeCapabilityApplication.create({
      data: {
        placeId: revisionPlace.id,
        applicantUserId: owner.id,
        kind: "PITCH",
        summary: "Updated.",
        hourlyRateMinor: 60_000,
        currency: "TND",
      },
    });
    await moderation.review(admin.id, "OWNER_REVISION", application.id, {
      decision: "REJECT",
      note: "Price unclear",
    });
    await deliver(revisionPlace.id);
    const rejectedUpdate = await db.userNotification.findMany({
      where: { recipientUserId: owner.id },
    });
    assert.equal(rejectedUpdate.length, 1);
    assert.equal(rejectedUpdate[0]!.type, "PITCH_UPDATE_REJECTED");
    assert.equal(
      notificationActionHref(
        rejectedUpdate[0]!.type,
        rejectedUpdate[0]!.contextType,
        rejectedUpdate[0]!.contextId,
      ),
      `/pitch/manage?placeId=${revisionPlace.id}`,
    );

    // Initial suggestion rejected -> suggester, no link (not an owner), distinct type.
    const rejectedPlace = await place("rejected", "PENDING", suggester.id);
    const rejectedCapability = await db.placeCapability.create({
      data: {
        placeId: rejectedPlace.id,
        kind: "PITCH",
        status: "PENDING",
        summary: "Suggested.",
        hourlyRateMinor: 40_000,
        currency: "TND",
      },
    });
    await moderation.review(admin.id, "INITIAL_SUGGESTION", rejectedCapability.id, {
      decision: "REJECT",
    });
    await deliver(rejectedPlace.id);
    const rejected = await db.userNotification.findFirst({
      where: { recipientUserId: suggester.id, type: "PITCH_APPLICATION_REJECTED" },
    });
    assert.ok(rejected);
    assert.equal(
      notificationActionHref(rejected.type, rejected.contextType, rejected.contextId),
      null,
    );

    // A reviewer who is also the applicant is not notified of their own decision.
    const ownPlace = await place("own", "PENDING", admin.id);
    const ownCapability = await db.placeCapability.create({
      data: {
        placeId: ownPlace.id,
        kind: "PITCH",
        status: "PENDING",
        summary: "Own.",
        hourlyRateMinor: 40_000,
        currency: "TND",
      },
    });
    await moderation.review(admin.id, "INITIAL_SUGGESTION", ownCapability.id, {
      decision: "APPROVE",
    });
    assert.equal(
      await db.outboxEvent.count({
        where: { topic: PITCH_APPLICATION_REVIEWED_TOPIC, aggregateId: ownPlace.id },
      }),
      0,
    );
  } finally {
    const eventIds = (
      await db.outboxEvent.findMany({
        where: { topic: PITCH_APPLICATION_REVIEWED_TOPIC, aggregateId: { in: placeIds } },
        select: { id: true },
      })
    ).map((event) => event.id);
    await db.userNotification.deleteMany({ where: { recipientUserId: { in: userIds } } });
    await db.outboxEvent.deleteMany({ where: { id: { in: eventIds } } });
    await db.auditLog.deleteMany({ where: { actorUserId: admin.id } });
    await db.placeCapabilityApplication.deleteMany({ where: { placeId: { in: placeIds } } });
    await db.placeCapability.deleteMany({ where: { placeId: { in: placeIds } } });
    await db.place.deleteMany({ where: { id: { in: placeIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  }
});
