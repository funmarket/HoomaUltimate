import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PrismaClient } from "@hooma/database";
import {
  createPlayerSportingRead,
  createPlayHoomaScoreReader,
} from "../apps/api/src/bootstrap/play-hooma-score.js";
import { PrismaRefereeBoardStore } from "../apps/api/src/modules/officiating/infrastructure/prisma-referee-board.store.js";

test("canonical Player Card batches preserve per-account organizer, attendance, discipline and daily outcomes", async () => {
  const db = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  let queries = 0;
  db.$on("query", () => {
    queries++;
  });
  const users = await Promise.all(Array.from({ length: 10 }, () => db.user.create({ data: {} })));
  const ids = users.map(({ id }) => id);
  const [a, b, c] = ids;
  assert.ok(a && b && c);
  const event = (creator: string) =>
    db.event.create({
      data: {
        createdByUserId: creator,
        type: "PLAY",
        title: "Score batch fixture",
        status: "COMPLETED",
        startsAt: new Date("2026-04-05T10:00:00Z"),
        timezone: "Africa/Tunis",
        playDetails: {
          create: { pitchType: "FIVE_A_SIDE", skillLevel: "MIXED", format: "FIVE_V_FIVE" },
        },
      },
    });
  const team = await db.team.create({
    data: { slug: `score-batch-${randomUUID()}`, name: "Score batch", createdByUserId: c },
  });
  const one = await event(a);
  const two = await event(c);
  try {
    await db.eventRsvp.createMany({
      data: [
        ...ids.map((userId) => ({ eventId: one.id, userId, status: "ATTENDED" as const })),
        { eventId: two.id, userId: b, status: "NO_SHOW" },
      ],
    });
    await db.userActiveDay.createMany({
      data: [
        { userId: a, day: new Date("2026-04-05") },
        { userId: b, day: new Date("2026-04-05") },
        { userId: b, day: new Date("2026-04-06") },
      ],
    });
    const red = await db.teamDisciplineCard.create({
      data: {
        teamId: team.id,
        userId: a,
        issuedByUserId: c,
        kind: "RED",
        reason: "Fixture",
        suspendedUntil: new Date("2026-04-09"),
      },
    });
    await db.teamDisciplineCard.createMany({
      data: Array.from({ length: 2 }, () => ({
        teamId: team.id,
        userId: a,
        issuedByUserId: c,
        kind: "YELLOW" as const,
        reason: "Fixture",
        consumedByRedId: red.id,
      })),
    });
    const board = new PrismaRefereeBoardStore(db);
    const read = createPlayHoomaScoreReader(createPlayerSportingRead(db, board, board));
    queries = 0;
    const batch = await read.many([a, b]);
    const batchQueries = queries;
    assert.equal(batch.get(a)?.overallRating, 64);
    assert.deepEqual(batch.get(a)?.cardTotals, { yellowCards: 2, redCards: 1 });
    assert.equal(batch.get(b)?.overallRating, 68);
    queries = 0;
    assert.deepEqual(batch.get(a), await read(a));
    assert.deepEqual(batch.get(b), await read(b));
    assert.ok(batchQueries < queries, `batch: ${batchQueries}, separate: ${queries}`);
    console.log(
      `Canonical score reads: ${batchQueries} batched DB queries vs ${queries} separate reads`,
    );
  } finally {
    await db.team.delete({ where: { id: team.id } });
    await db.event.deleteMany({ where: { id: { in: [one.id, two.id] } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
