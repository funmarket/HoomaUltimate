import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { WATCH_MATCH_LOGO_RECONCILE_TOPIC } from "@hooma/contracts/events";
import { getDatabaseClient } from "@hooma/database";
import { buildMediaObjectKey } from "@hooma/media-processing";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";
import { PrismaWatchMatchLogoRepository } from "../apps/api/src/modules/events/infrastructure/prisma-watch-match-logo.repository.js";

const db = getDatabaseClient();

async function fixture() {
  const user = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `watch-match-logo-${randomUUID()}`,
      name: "Match logo place",
      address: "1 Match Street",
      moderationStatus: "APPROVED",
      suggestedByUserId: user.id,
    },
  });
  const event = await db.event.create({
    data: {
      timezone: "Africa/Tunis",
      placeId: place.id,
      createdByUserId: user.id,
      type: "WATCH",
      title: "Match",
      startsAt: new Date(Date.now() + 60_000),
    },
  });
  await db.watchEventDetails.create({
    data: {
      eventId: event.id,
      teamOneName: "One",
      teamOneLogoUrl: "https://example.test/one.png",
      teamTwoName: "Two",
      teamTwoLogoUrl: "https://example.test/two.png",
    },
  });
  const cleanup = async () => {
    await db.outboxEvent.deleteMany({ where: { aggregateId: event.id } });
    await db.event.delete({ where: { id: event.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.delete({ where: { id: user.id } });
  };
  return { event, cleanup };
}

function media(eventId: string, slot: "teamOne" | "teamTwo") {
  const mediaId = randomUUID();
  return {
    eventId,
    slot,
    mediaId,
    objectKey: buildMediaObjectKey({
      scope: "staging",
      namespace: "WATCH_MEDIA",
      ownerId: eventId,
      mediaId,
      variant: "master",
    }),
    contentType: "image/webp" as const,
    sizeBytes: 40,
  };
}

test("Match logo slots adopt, replace and remove independently with durable exact cleanup", async () => {
  const f = await fixture();
  const repo = new PrismaWatchMatchLogoRepository(db);
  const one = media(f.event.id, "teamOne");
  const two = media(f.event.id, "teamTwo");
  const replacement = media(f.event.id, "teamOne");
  try {
    await repo.prepare(one);
    await repo.adopt(one);
    await repo.prepare(two);
    await repo.adopt(two);
    let row = await db.watchEventDetails.findUniqueOrThrow({ where: { eventId: f.event.id } });
    assert.equal(
      row.teamOneLogoUrl,
      `/api/public/v1/events/${f.event.id}/match-logo/teamOne/${one.mediaId}`,
    );
    assert.equal(
      row.teamTwoLogoUrl,
      `/api/public/v1/events/${f.event.id}/match-logo/teamTwo/${two.mediaId}`,
    );
    const publicEvent = await new PrismaEventRepository(db).getPublic(f.event.id);
    assert.equal(publicEvent?.watchDetails?.kind, "MATCH");
    assert.equal(JSON.stringify(publicEvent).includes("objectKey"), false);
    await repo.prepare(replacement);
    await repo.adopt(replacement);
    const retired = await db.outboxEvent.findUniqueOrThrow({ where: { id: one.mediaId } });
    assert.equal(retired.topic, WATCH_MATCH_LOGO_RECONCILE_TOPIC);
    assert.deepEqual(retired.payload, {
      eventId: f.event.id,
      slot: "teamOne",
      mediaId: one.mediaId,
      objectKey: one.objectKey,
    });
    assert.equal(
      await repo.current(f.event.id, "teamOne", replacement.mediaId).then(Boolean),
      true,
    );
    assert.equal(await repo.current(f.event.id, "teamTwo", two.mediaId).then(Boolean), true);
    assert.equal(await repo.remove(f.event.id, "teamTwo"), true);
    row = await db.watchEventDetails.findUniqueOrThrow({ where: { eventId: f.event.id } });
    assert.equal(row.teamTwoLogoUrl, null);
    assert.equal(row.teamOneLogoMediaId, replacement.mediaId);
    assert.equal(
      (await db.outboxEvent.findUniqueOrThrow({ where: { id: two.mediaId } })).topic,
      WATCH_MATCH_LOGO_RECONCILE_TOPIC,
    );
  } finally {
    await f.cleanup();
  }
});
