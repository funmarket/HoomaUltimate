import assert from "node:assert/strict";
import test from "node:test";
import { eventCreateSchema } from "@hooma/contracts";
import { getDatabaseClient } from "@hooma/database";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";
import { weeklyOccurrences } from "../apps/api/src/modules/events/domain/event-recurrence.js";

const db = getDatabaseClient();

test("a weekly Play game is created as independent games with their own chat and play details", async () => {
  const organiser = await db.user.create({ data: {} });
  const community = await db.community.create({
    data: {
      name: `Weekly ${organiser.id}`,
      slug: `weekly-${organiser.id}`,
      createdByUserId: organiser.id,
    },
  });
  const input = eventCreateSchema.parse({
    communityId: community.id,
    title: "Thursday five-a-side",
    startsAt: "2026-12-17T18:00:00.000Z",
    timezone: "Africa/Tunis",
    endsAt: "2026-12-17T19:00:00.000Z",
    repeatWeeks: 2,
    play: { pitchType: "FIVE_A_SIDE", format: "FIVE_V_FIVE", reconfirmationEnabled: true },
  });
  try {
    const first = await new PrismaEventRepository(db).createWeekly(
      organiser.id,
      input,
      weeklyOccurrences(new Date(input.startsAt), new Date(input.endsAt!), input.timezone, 2),
    );
    const games = await db.event.findMany({
      where: { createdByUserId: organiser.id },
      orderBy: { startsAt: "asc" },
      include: { playDetails: true, chatRoom: true },
    });
    assert.equal(games.length, 3);
    assert.equal(games[0]!.id, first.id);
    assert.deepEqual(
      games.map((game) => game.startsAt.toISOString()),
      ["2026-12-17T18:00:00.000Z", "2026-12-24T18:00:00.000Z", "2026-12-31T18:00:00.000Z"],
    );
    assert.ok(games.every((game) => game.playDetails?.reconfirmationEnabled && game.chatRoom));
  } finally {
    await db.event.deleteMany({ where: { createdByUserId: organiser.id } });
    await db.community.deleteMany({ where: { id: community.id } });
    await db.user.deleteMany({ where: { id: organiser.id } });
  }
});
