import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { EventService } from "../apps/api/src/modules/events/application/event.service.js";
import { EventError } from "../apps/api/src/modules/events/domain/event-error.js";
import { PrismaEventRepository } from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";

const db = getDatabaseClient();
const DAY = 24 * 60 * 60_000;

test("an organiser invites only players from their own earlier games, once, without enrolling them", async () => {
  const users = await Promise.all(Array.from({ length: 8 }, () => db.user.create({ data: {} })));
  const [organiser, played, attended, noShow, cancelled, already, invited, stranger] = users;
  const community = await db.community.create({
    data: {
      name: `Prev ${organiser!.id}`,
      slug: `prev-${organiser!.id}`,
      createdByUserId: organiser!.id,
    },
  });
  const game = (startsInDays: number, title: string, createdBy = organiser!.id) =>
    db.event.create({
      data: {
        communityId: community.id,
        createdByUserId: createdBy,
        type: "PLAY",
        title,
        startsAt: new Date(Date.now() + startsInDays * DAY),
        timezone: "Africa/Tunis",
        playDetails: {
          create: { pitchType: "FIVE_A_SIDE", skillLevel: "MIXED", format: "FIVE_V_FIVE" },
        },
      },
    });
  const [lastWeek, twoWeeks, others, upcoming] = await Promise.all([
    game(-7, "Last week"),
    game(-14, "Two weeks ago"),
    game(-3, "Someone else's game", stranger!.id),
    game(7, "Next week"),
  ]);
  const rsvp = (
    eventId: string,
    user: { id: string },
    status: "CONFIRMED" | "ATTENDED" | "NO_SHOW" | "CANCELLED",
  ) => db.eventRsvp.create({ data: { eventId, userId: user.id, status } });
  const service = new EventService(
    new PrismaEventRepository(db),
    { requireCoach: async () => undefined } as never,
    {} as never,
  );
  try {
    await Promise.all([
      rsvp(lastWeek.id, played!, "CONFIRMED"),
      rsvp(twoWeeks.id, played!, "ATTENDED"),
      rsvp(lastWeek.id, attended!, "ATTENDED"),
      rsvp(lastWeek.id, noShow!, "NO_SHOW"),
      rsvp(lastWeek.id, cancelled!, "CANCELLED"),
      rsvp(lastWeek.id, already!, "CONFIRMED"),
      rsvp(lastWeek.id, invited!, "CONFIRMED"),
      rsvp(others.id, stranger!, "CONFIRMED"),
      rsvp(upcoming.id, already!, "CONFIRMED"),
    ]);
    await db.eventPlayerInvite.create({
      data: { eventId: upcoming.id, targetUserId: invited!.id, invitedByUserId: organiser!.id },
    });

    const { players } = await service.previousPlayersForInvite(organiser!.id, upcoming.id);
    assert.deepEqual(
      players.map((p) => [p.userId, p.gamesTogether]),
      [
        [played!.id, 2],
        [attended!.id, 1],
      ],
      "most games first; no-shows, cancelled, already joined/invited, other organisers' players excluded",
    );

    await assert.rejects(
      () => service.invitePreviousPlayer(organiser!.id, upcoming.id, stranger!.id),
      (error: unknown) => error instanceof EventError && error.code === "EVENT_INVITE_NOT_ELIGIBLE",
    );
    await service.invitePreviousPlayer(organiser!.id, upcoming.id, played!.id);
    await assert.rejects(
      () => service.invitePreviousPlayer(organiser!.id, upcoming.id, played!.id),
      (error: unknown) => error instanceof EventError && error.code === "EVENT_INVITE_NOT_ELIGIBLE",
      "a pending invitation is not repeated",
    );
    assert.equal(
      await db.eventRsvp.count({ where: { eventId: upcoming.id, userId: played!.id } }),
      0,
      "an invitation never enrolls the player",
    );
    assert.equal(await db.eventPlayerInvite.count({ where: { eventId: upcoming.id } }), 2);
  } finally {
    const ids = [lastWeek.id, twoWeeks.id, others.id, upcoming.id];
    await db.event.deleteMany({ where: { id: { in: ids } } });
    await db.community.deleteMany({ where: { id: community.id } });
    await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  }
});
