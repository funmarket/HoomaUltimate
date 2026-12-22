import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import {
  countPublicPlayOrganizerGames,
  playAttendanceTotals,
} from "../apps/api/src/modules/events/infrastructure/prisma-event.repository.js";

test("Play can purge old detail once without losing lifetime stats, shared covers or live dependencies", async () => {
  const db = getDatabaseClient();
  const now = new Date();
  const hours = (value: number) => new Date(now.getTime() + value * 3_600_000);
  const users = await Promise.all(Array.from({ length: 3 }, () => db.user.create({ data: {} })));
  const [organizer, attendee, absent] = users;
  assert.ok(organizer && attendee && absent);
  const place = await db.place.create({
    data: {
      slug: `retention-venue-${organizer.id}`,
      name: "Shared pitch",
      address: "Test address",
      suggestedByUserId: organizer.id,
      moderationStatus: "APPROVED",
      images: { create: { imageUrl: "https://example.invalid/retention-pitch.png" } },
    },
    include: { images: true },
  });
  const fixture = (
    title: string,
    startsAt: number,
    options: { endsAt?: number; private?: boolean } = {},
  ) =>
    db.event.create({
      data: {
        type: "PLAY",
        status: "PUBLISHED",
        title,
        timezone: "Africa/Tunis",
        createdByUserId: organizer.id,
        placeId: place.id,
        startsAt: hours(startsAt),
        endsAt: hours(options.endsAt ?? startsAt + 1),
        playDetails: {
          create: {
            pitchType: "FIVE_A_SIDE",
            format: "FIVE_V_FIVE",
            visibility: options.private ? "PRIVATE" : "OPEN",
          },
        },
      },
    });

  try {
    const recent = await Promise.all(
      Array.from({ length: 10 }, (_, i) => fixture("recent", -1 - i, { private: i === 0 })),
    );
    const [oldPublic, oldPrivate, ongoing, beforeCorrectionClose, upcoming, referee, linkedRide] =
      await Promise.all([
        fixture("old public", -75),
        fixture("old private", -76, { private: true }),
        fixture("still being played", -12, { endsAt: 1 }),
        fixture("attendance corrections still allowed", -13),
        fixture("upcoming", 2),
        fixture("official result dependency", -78),
        fixture("Ride dependency", -79),
      ]);
    await db.officiatingMatch.create({ data: { enabled: true, playEventId: referee.id } });
    await db.rideRequest.create({
      data: {
        requesterUserId: organizer.id,
        eventId: linkedRide.id,
        pickupAreaLabel: "Test",
        desiredDepartureAt: hours(2),
        expiresAt: hours(3),
        passengerCount: 1,
      },
    });
    await db.eventRsvp.createMany({
      data: [
        { eventId: oldPublic.id, userId: attendee.id, status: "ATTENDED" },
        { eventId: oldPublic.id, userId: absent.id, status: "NO_SHOW" },
        { eventId: oldPrivate.id, userId: attendee.id, status: "ATTENDED" },
        { eventId: recent[0]!.id, userId: absent.id, status: "ATTENDED" },
      ],
    });
    const totals = () =>
      Promise.all([
        countPublicPlayOrganizerGames(db, organizer.id, now),
        playAttendanceTotals(db, attendee.id),
        playAttendanceTotals(db, absent.id),
      ]);
    const before = await totals();
    assert.deepEqual(before.slice(1), [
      { attended: 2, noShows: 0 },
      { attended: 1, noShows: 1 },
    ]);

    const { cleanupOldPlayGames } = await import("../apps/worker/src/events/play-retention.js");
    await Promise.all([cleanupOldPlayGames(db, now), cleanupOldPlayGames(db, now)]);
    await cleanupOldPlayGames(db, now);
    assert.equal(await db.event.count({ where: { id: { in: [oldPublic.id, oldPrivate.id] } } }), 0);
    assert.equal(
      await db.eventRsvp.count({ where: { eventId: { in: [oldPublic.id, oldPrivate.id] } } }),
      0,
    );
    assert.deepEqual(await totals(), before);
    const protectedGames = [
      ...recent,
      ongoing,
      beforeCorrectionClose,
      upcoming,
      referee,
      linkedRide,
    ];
    assert.equal(
      await db.event.count({
        where: { id: { in: protectedGames.map(({ id }) => id) }, placeId: place.id },
      }),
      protectedGames.length,
    );
    assert.deepEqual(await db.placeImage.findMany({ where: { placeId: place.id } }), place.images);
  } finally {
    await db.rideRequest.deleteMany({ where: { requesterUserId: organizer.id } });
    await db.officiatingMatch.deleteMany({
      where: { playEvent: { createdByUserId: organizer.id } },
    });
    await db.event.deleteMany({ where: { createdByUserId: organizer.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } });
  }
});
