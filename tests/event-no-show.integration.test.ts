import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";

const db: PrismaClient = getDatabaseClient();

async function fixture() {
  const [creator, a, b, c] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const event = await db.event.create({
    data: {
      createdByUserId: creator!.id,
      type: "PLAY",
      title: "No-show fixture",
      startsAt: new Date(Date.now() - 3 * 60 * 60_000),
      timezone: "Africa/Tunis",
      endsAt: new Date(Date.now() - 60 * 60_000),
      playDetails: {
        create: { pitchType: "FIVE_A_SIDE", skillLevel: "MIXED", format: "FIVE_V_FIVE" },
      },
    },
  });
  await db.eventRsvp.createMany({
    data: [
      { eventId: event.id, userId: a!.id, status: "CONFIRMED" },
      { eventId: event.id, userId: b!.id, status: "ATTENDED" },
      { eventId: event.id, userId: c!.id, status: "WAITLISTED" },
    ],
  });
  return {
    repository: new PrismaEventRepository(db),
    event,
    ids: { a: a!.id, b: b!.id, c: c!.id },
    async cleanup() {
      await db.event.delete({ where: { id: event.id } });
      await db.user.deleteMany({ where: { id: { in: [creator!.id, a!.id, b!.id, c!.id] } } });
    },
  };
}

const status = async (eventId: string, userId: string) =>
  (await db.eventRsvp.findUniqueOrThrow({ where: { eventId_userId: { eventId, userId } } })).status;

test("only a confirmed player becomes a no-show and the organiser can correct it", async () => {
  const f = await fixture();
  try {
    assert.equal(await f.repository.markNoShow(f.event.id, f.ids.a), "MARKED");
    assert.equal(await status(f.event.id, f.ids.a), "NO_SHOW");
    assert.equal(await f.repository.markNoShow(f.event.id, f.ids.a), "ALREADY_MARKED");
    assert.equal(await f.repository.markNoShow(f.event.id, f.ids.b), "ATTENDED");
    assert.equal(await status(f.event.id, f.ids.b), "ATTENDED");
    assert.equal(await f.repository.markNoShow(f.event.id, f.ids.c), "NOT_ELIGIBLE");
    assert.equal(await f.repository.clearNoShow(f.event.id, f.ids.a), "CLEARED");
    assert.equal(await status(f.event.id, f.ids.a), "CONFIRMED");
    assert.equal(await f.repository.clearNoShow(f.event.id, f.ids.a), "NOT_MARKED");
    assert.equal(await f.repository.clearNoShow(f.event.id, f.ids.b), "NOT_MARKED");
  } finally {
    await f.cleanup();
  }
});

test("a recorded no-show cannot be erased by the player cancelling or rejoining", async () => {
  const f = await fixture();
  try {
    await f.repository.markNoShow(f.event.id, f.ids.a);
    assert.deepEqual(await f.repository.cancelRsvp(f.event.id, f.ids.a), {
      cancelled: false,
      promotedUserId: null,
    });
    assert.equal(await status(f.event.id, f.ids.a), "NO_SHOW");
    await assert.rejects(() => f.repository.join(f.event.id, f.ids.a), /EVENT_NOT_ACTIVE/);
    assert.equal(await status(f.event.id, f.ids.a), "NO_SHOW");
    const roster = await f.repository.attendanceRoster(f.event.id);
    assert.deepEqual(roster.map((row) => row.status).sort(), ["ATTENDED", "NO_SHOW"]);
  } finally {
    await f.cleanup();
  }
});
