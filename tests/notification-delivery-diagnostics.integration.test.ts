import assert from "node:assert/strict";
import test from "node:test";
import {
  PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC,
  PITCH_SLOT_RELEASED_TOPIC,
} from "@hooma/contracts/pitch";
import { WHISTLE_NOTIFICATION_REQUESTED_TOPIC } from "@hooma/contracts/whistle";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PrismaNotificationDeliveryRepository } from "../apps/api/src/modules/notifications/infrastructure/prisma-notification-delivery.repository.js";

const db = getDatabaseClient();
const delivery = new PrismaNotificationDeliveryRepository(db, new PrismaAuditWriter(db));

test("delivery diagnostics report scoped queue wait and retry metadata without exposing payloads", async () => {
  const now = new Date("2000-01-01T12:00:00.000Z");
  const dueAt = new Date(now.getTime() - 3_000);
  const nextRetryAt = new Date(now.getTime() + 30_000);
  const ids: string[] = [];
  try {
    const createEvent = async (
      topic: string,
      status: "PENDING" | "FAILED" | "DELIVERED",
      availableAt: Date,
      attempts: number,
    ) => {
      const { id } = await db.outboxEvent.create({
        data: {
          topic,
          status,
          availableAt,
          attempts,
          payload: { private: "private payload marker" },
          lastError: "private error marker",
        },
        select: { id: true },
      });
      ids.push(id);
      return id;
    };

    await createEvent(WHISTLE_NOTIFICATION_REQUESTED_TOPIC, "PENDING", dueAt, 0);
    const retry = await createEvent(PITCH_SLOT_RELEASED_TOPIC, "PENDING", nextRetryAt, 2);
    const failedPitch = await createEvent(
      PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC,
      "FAILED",
      dueAt,
      8,
    );
    const unrelated = await createEvent("unrelated.test.event", "PENDING", new Date(0), 4);
    const delivered = await createEvent(PITCH_SLOT_RELEASED_TOPIC, "DELIVERED", new Date(0), 1);

    const status = await delivery.status(now);
    assert.equal(status.oldestDueWaitMs, 3_000);
    const retryRow = status.retrying.find(({ id }) => id === retry);
    assert.equal(retryRow?.attempts, 2);
    assert.deepEqual(retryRow?.availableAt, nextRetryAt);
    assert.ok(!status.retrying.some(({ id }) => id === unrelated || id === delivered));

    const failure = (await delivery.failures()).find(({ id }) => id === failedPitch);
    assert.equal(failure?.replaySupported, false);
    assert.equal(await delivery.replay(failedPitch, "test-operator", now), false);
    assert.doesNotMatch(JSON.stringify([status, failure]), /private (payload|error) marker/);
  } finally {
    await db.outboxEvent.deleteMany({ where: { id: { in: ids } } });
  }
});
