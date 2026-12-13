import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import { eventReconfirmOpensAt } from "../apps/api/src/modules/events/domain/event-policy.js";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";

const db: PrismaClient = getDatabaseClient();

test("reconfirmation opens exactly 24 hours before kickoff", () => {
  const startsAt = new Date("2026-12-12T18:00:00.000Z");
  assert.equal(eventReconfirmOpensAt(startsAt).toISOString(), "2026-12-11T18:00:00.000Z");
});

test("a confirmed player reconfirms once; cancelling clears it; others cannot", async () => {
  const [creator, a, b] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const event = await db.event.create({
    data: {
      createdByUserId: creator!.id,
      type: "PLAY",
      title: "Reconfirm fixture",
      startsAt: new Date(Date.now() + 12 * 60 * 60_000),
      timezone: "Africa/Tunis",
      playDetails: {
        create: {
          pitchType: "FIVE_A_SIDE",
          skillLevel: "MIXED",
          format: "FIVE_V_FIVE",
          reconfirmationEnabled: true,
        },
      },
    },
  });
  const repository = new PrismaEventRepository(db);
  try {
    await db.eventRsvp.createMany({
      data: [
        { eventId: event.id, userId: a!.id, status: "CONFIRMED" },
        { eventId: event.id, userId: b!.id, status: "WAITLISTED" },
      ],
    });
    assert.equal((await repository.access(event.id))?.playReconfirmation, true);
    assert.equal(await repository.reconfirm(event.id, b!.id), "NOT_CONFIRMED");
    assert.equal(await repository.reconfirm(event.id, creator!.id), "NOT_CONFIRMED");
    assert.equal(await repository.reconfirm(event.id, a!.id), "RECONFIRMED");
    assert.equal(await repository.reconfirm(event.id, a!.id), "ALREADY_RECONFIRMED");
    const roster = await repository.attendanceRoster(event.id);
    assert.equal(roster.find((p) => p.userId === a!.id)?.reconfirmedAt instanceof Date, true);
    assert.equal((await repository.getRsvp(event.id, a!.id))?.status, "CONFIRMED");

    await repository.cancelRsvp(event.id, a!.id);
    assert.equal((await repository.getRsvp(event.id, a!.id))?.reconfirmedAt, null);
    await repository.join(event.id, a!.id);
    assert.equal((await repository.getRsvp(event.id, a!.id))?.reconfirmedAt, null);
  } finally {
    await db.event.delete({ where: { id: event.id } });
    await db.user.deleteMany({ where: { id: { in: [creator!.id, a!.id, b!.id] } } });
  }
});
