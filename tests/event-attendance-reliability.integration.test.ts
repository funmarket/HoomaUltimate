import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, type PrismaClient } from "@hooma/database";
import { attendanceSummary } from "../apps/api/src/modules/events/application/attendance-reliability.js";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";

const db: PrismaClient = getDatabaseClient();

test("rate stays hidden until three outcomes are recorded", () => {
  assert.deepEqual(attendanceSummary(undefined), { recorded: 0, attended: 0, rate: null });
  assert.equal(attendanceSummary({ attended: 1, noShow: 1 }).rate, null);
  assert.equal(attendanceSummary({ attended: 3, noShow: 1 }).rate, 0.75);
});

test("tallies count only recorded Play outcomes per user", async () => {
  const [creator, player, other] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const mk = (type: "PLAY" | "WATCH") =>
    db.event.create({
      data: {
        createdByUserId: creator!.id,
        type,
        title: "Reliability fixture",
        startsAt: new Date(Date.now() - 3 * 60 * 60_000),
        timezone: "Africa/Tunis",
        endsAt: new Date(Date.now() - 60 * 60_000),
        ...(type === "PLAY"
          ? {
              playDetails: {
                create: { pitchType: "FIVE_A_SIDE", skillLevel: "MIXED", format: "FIVE_V_FIVE" },
              },
            }
          : {}),
      },
    });
  const plays = await Promise.all([mk("PLAY"), mk("PLAY"), mk("PLAY")]);
  const watch = await mk("WATCH");
  const events = [...plays, watch];
  try {
    await db.eventRsvp.createMany({
      data: [
        { eventId: plays[0]!.id, userId: player!.id, status: "ATTENDED" },
        { eventId: plays[1]!.id, userId: player!.id, status: "ATTENDED" },
        { eventId: plays[2]!.id, userId: player!.id, status: "NO_SHOW" },
        { eventId: watch.id, userId: player!.id, status: "ATTENDED" },
        { eventId: plays[0]!.id, userId: other!.id, status: "CONFIRMED" },
      ],
    });
    const tallies = await new PrismaEventRepository(db).attendanceTallies([player!.id, other!.id]);
    assert.deepEqual(tallies.get(player!.id), { attended: 2, noShow: 1 });
    assert.equal(tallies.has(other!.id), false);
  } finally {
    await db.event.deleteMany({ where: { id: { in: events.map((e) => e.id) } } });
    await db.user.deleteMany({ where: { id: { in: [creator!.id, player!.id, other!.id] } } });
  }
});
