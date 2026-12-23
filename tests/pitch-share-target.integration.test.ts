import { readMemberHome } from "../apps/api/src/modules/discovery/application/home-now-member.js";
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { pitchBoardBookingCardsSchema, pitchGroupBookingCardsSchema } from "@hooma/contracts/pitch";
import { getDatabaseClient } from "@hooma/database";
import { createPitchShareTargetMembership } from "../apps/api/src/bootstrap/pitch-share-target-membership.js";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import { AthletesContentAuthorization } from "../apps/api/src/modules/athletes/application/athletes-content-authorizer.js";
import { PrismaAthletesRepository } from "../apps/api/src/modules/athletes/infrastructure/prisma-athletes.repository.js";
import { CommunityService } from "../apps/api/src/modules/communities/application/community.service.js";
import { PrismaCommunityRepository } from "../apps/api/src/modules/communities/infrastructure/prisma-community.repository.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";
import { PitchShareTargetService } from "../apps/api/src/modules/pitch/application/pitch-share-target.service.js";
import { PrismaPitchShareTargetRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-share-target.repository.js";
import { registerPitchShareTargetRoutes } from "../apps/api/src/modules/pitch/http/pitch-member-share-targets.routes.js";
import { PrismaEventPitchLinkReader } from "../apps/api/src/modules/events/infrastructure/prisma-event-pitch-link.reader.js";
import { TeamService } from "../apps/api/src/modules/teams/application/team.service.js";
import { PrismaTeamRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team.repository.js";
import { createPitchApi } from "../packages/frontend/src/pitch/api.js";

const db = getDatabaseClient();
const code = (expected: string) => (error: unknown) =>
  error instanceof Error && "code" in error && error.code === expected;

async function fixture() {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const users = await Promise.all(Array.from({ length: 3 }, () => db.user.create({ data: {} })));
  const [booker, mate, stranger] = users as [
    (typeof users)[0],
    (typeof users)[0],
    (typeof users)[0],
  ];
  await db.userPresentation.createMany({
    data: [
      { userId: booker.id, username: `booker${suffix}`.slice(0, 30), displayName: "Booker One" },
    ],
  });
  const place = await db.place.create({
    data: {
      slug: `share-target-${suffix}`,
      name: `Share Target ${suffix}`,
      address: "1 Group Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: booker.id,
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Group fixture",
          hourlyRateMinor: 0,
          currency: "TND",
          reviewedByUserId: booker.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Group field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 0,
      currency: "TND",
    },
  });
  const booking = await db.pitchBooking.create({
    data: {
      resourceId: resource.id,
      bookedByUserId: booker.id,
      startsAt: new Date("2030-03-04T09:00:00Z"),
      endsAt: new Date("2030-03-04T10:00:00Z"),
      durationMinutes: 60,
      quotedPriceMinor: 0,
      quotedCurrency: "TND",
      idempotencyKey: "0f1c2d3e-4a5b-4c6d-8e7f-0000000000aa",
      callbackPhone: "+21620123456",
      confirmedAt: new Date("2030-02-01T00:00:00Z"),
    },
  });
  const community = await db.community.create({
    data: {
      slug: `group-community-${suffix}`,
      name: "Group Community",
      createdByUserId: booker.id,
      memberships: {
        create: [
          { userId: booker.id, role: "FOUNDER" },
          { userId: mate.id, role: "MEMBER" },
        ],
      },
    },
  });
  const team = await db.team.create({
    data: {
      slug: `group-team-${suffix}`,
      name: "Group Team",
      createdByUserId: booker.id,
      players: { create: [{ userId: booker.id }, { userId: mate.id }] },
    },
  });
  const athletes = await db.athletesCommunity.create({
    data: {
      slug: `group-athletes-${suffix}`,
      name: "Group Athletes",
      sport: "RUNNING",
      createdByUserId: booker.id,
      memberships: { create: [{ userId: booker.id, role: "FOUNDER" }, { userId: mate.id }] },
    },
  });
  const membership = createPitchShareTargetMembership({
    communities: new CommunityService(new PrismaCommunityRepository(db), {} as never),
    athletes: new AthletesContentAuthorization(new PrismaAthletesRepository(db)),
    teams: {
      isActiveMember: (id, userId) => new PrismaTeamRepository(db).isActiveMember(id, userId),
      canManageTeamEvents: (id, userId) =>
        new TeamService(
          new PrismaTeamRepository(db),
          {} as never,
          {} as never,
          {} as never,
        ).canManageTeamEvents(id, userId),
    },
  });
  const created: string[] = [];
  const calendar = {
    async createEntry(_userId: string, athletesId: string, facts: { fieldName: string }) {
      const entry = await db.athletesCalendarEntry.create({
        data: {
          id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          athletesCommunityId: athletesId,
          title: facts.fieldName,
          startsAt: new Date("2030-03-04T09:00:00Z"),
          endsAt: new Date("2030-03-04T10:00:00Z"),
          timezone: "Africa/Tunis",
          createdByUserId: booker.id,
        },
      });
      created.push(entry.id);
      return { entryId: entry.id };
    },
  };
  const service = (now = "2030-03-01T00:00:00Z") =>
    new PitchShareTargetService(
      new PrismaPitchShareTargetRepository(db, new PrismaEventPitchLinkReader(db)),
      membership,
      calendar,
      () => new Date(now),
    );
  return {
    booker,
    mate,
    stranger,
    booking,
    place,
    resource,
    community,
    team,
    athletes,
    service,
    created,
    async cleanup() {
      await db.pitchBookingShareTarget.updateMany({
        where: { bookingId: booking.id },
        data: { promotedEntryId: null },
      });
      await db.athletesCalendarEntry.deleteMany({ where: { id: { in: created } } });
      await db.pitchBookingShareTarget.deleteMany({ where: { bookingId: booking.id } });
      await db.pitchBooking.delete({ where: { id: booking.id } });
      await db.pitchResource.delete({ where: { id: resource.id } });
      await db.place.delete({ where: { id: place.id } });
      await db.community.delete({ where: { id: community.id } });
      await db.team.delete({ where: { id: team.id } });
      await db.athletesCommunity.delete({ where: { id: athletes.id } });
      await db.userPresentation.deleteMany({ where: { userId: booker.id } });
      await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    },
  };
}

async function withPitchReads(
  service: PitchShareTargetService,
  userId: string,
  assertions: (base: string) => Promise<void>,
) {
  const app = express();
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId } as AuthenticatedRequest["auth"];
    next();
  });
  const router = express.Router();
  registerPitchShareTargetRoutes(router, service);
  app.use("/api/v1/pitch", router);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    await assertions(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("a booker shares a live reservation with a Community, Team and Athletes group they belong to; members see one card", async () => {
  const f = await fixture();
  try {
    const targets = [
      { targetType: "COMMUNITY", targetId: f.community.id },
      { targetType: "TEAM", targetId: f.team.id },
      { targetType: "ATHLETES", targetId: f.athletes.id },
    ] as const;
    for (const target of targets) {
      await f.service().shareWithGroup(f.booker.id, f.booking.id, target);
    }
    await f.service().shareWithGroup(f.booker.id, f.booking.id, targets[0]); // idempotent
    assert.equal(
      (await f.service().listBookingTargets(f.booker.id, f.booking.id)).targets.length,
      3,
    );

    for (const target of targets) {
      const cards = await f.service().listGroupCards(f.mate.id, target.targetType, target.targetId);
      const parsed = pitchGroupBookingCardsSchema.parse(cards);
      assert.equal(parsed.items.length, 1);
      const card = parsed.items[0]!;
      assert.equal(card.state, "CONFIRMED");
      assert.equal(card.canJoin, true);
      assert.equal(card.sharedBy.displayName, "Booker One");
      assert.equal(card.playEventId, null);
      assert.equal(JSON.stringify(card).includes("20123456"), false, "no callback phone");
    }
  } finally {
    await f.cleanup();
  }
});

test("only the booker shares, only members share to or read a group, and non-members are refused", async () => {
  const f = await fixture();
  try {
    const community = { targetType: "COMMUNITY", targetId: f.community.id } as const;
    await assert.rejects(
      f.service().shareWithGroup(f.stranger.id, f.booking.id, community),
      code("PITCH_BOOKING_NOT_FOUND"),
    );
    await assert.rejects(
      f.service().shareWithGroup(f.mate.id, f.booking.id, community),
      code("PITCH_BOOKING_NOT_FOUND"),
      "a group mate cannot share someone else's reservation",
    );
    await assert.rejects(
      f.service().shareWithGroup(f.booker.id, f.booking.id, {
        targetType: "TEAM",
        targetId: "missing-team",
      }),
      code("PITCH_SHARE_TARGET_MEMBER_REQUIRED"),
    );
    await f.service().shareWithGroup(f.booker.id, f.booking.id, community);
    await assert.rejects(
      f.service().listGroupCards(f.stranger.id, "COMMUNITY", f.community.id),
      code("PITCH_SHARE_TARGET_MEMBER_REQUIRED"),
    );
  } finally {
    await f.cleanup();
  }
});

test("Pitch board hides started bookings without removing booking records or changing legacy reads", async () => {
  const f = await fixture();
  try {
    const community = { targetType: "COMMUNITY", targetId: f.community.id } as const;
    const athletes = { targetType: "ATHLETES", targetId: f.athletes.id } as const;
    const service = f.service("2030-03-04T08:59:59.999Z");
    await db.pitchBooking.update({
      where: { id: f.booking.id },
      data: {
        confirmedAt: null,
        quotedPriceMinor: 5719,
        paymentMethod: "CASH",
        paymentStatus: "UNPAID",
      },
    });
    for (const target of [community, athletes]) {
      await service.shareWithGroup(f.booker.id, f.booking.id, target);
    }
    const coverUrl = "https://example.test/pitch-approved.webp";
    await db.placeImage.createMany({
      data: [
        { placeId: f.place.id, imageUrl: "https://example.test/pitch-second.webp", sortOrder: 1 },
        {
          placeId: f.place.id,
          imageUrl: coverUrl,
          sortOrder: 0,
          objectKey: "fixture-private-object",
        },
      ],
    });
    const link = await db.event.create({
      data: {
        type: "PLAY",
        title: "Fixture private match",
        startsAt: f.booking.startsAt,
        timezone: "Africa/Tunis",
        pitchBookingId: f.booking.id,
        createdByUserId: f.booker.id,
        playDetails: {
          create: { pitchType: "FIVE_A_SIDE", format: "FIVE_V_FIVE", visibility: "PRIVATE" },
        },
      },
    });
    const path = (base: string, target: typeof community | typeof athletes) =>
      `${base}/api/v1/pitch/share-targets/${target.targetType.toLowerCase()}/${target.targetId}/bookings?view=board`;
    await withPitchReads(service, f.mate.id, async (base) => {
      const read = async (target: typeof community | typeof athletes) => {
        const response = await fetch(path(base, target));
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        const raw = await response.text();
        for (const secret of [
          f.booking.id,
          f.booker.id,
          "Booker One",
          "20123456",
          "5719",
          "fixture-private-object",
        ])
          assert.equal(raw.includes(secret), false);
        return pitchBoardBookingCardsSchema.parse(JSON.parse(raw));
      };
      const initial = await read(community);
      assert.equal(
        initial.items.length,
        1,
        "an eligible reservation stays visible right up to its start",
      );
      assert.deepEqual(initial.items[0], {
        cardId: initial.items[0]?.cardId,
        state: "AWAITING_CONFIRMATION",
        startsAt: f.booking.startsAt.toISOString(),
        endsAt: f.booking.endsAt.toISOString(),
        timeZone: "Africa/Tunis",
        placeId: f.place.id,
        placeName: f.place.name,
        fieldName: f.resource.name,
        format: "FIVE_V_FIVE",
        proposal: null,
        playEventId: null,
        coverUrl,
      });
      const api = createPitchApi({ baseUrl: base });
      assert.deepEqual(await api.listBoardBookingCards("COMMUNITY", f.community.id), initial);
      const legacy = await api.listGroupBookingCards("COMMUNITY", f.community.id);
      assert.equal(legacy.items[0]?.sharedBy.displayName, "Booker One");
      assert.equal(legacy.items[0]?.playEventId, link.id, "legacy link contract is unchanged");
      const proposal = (await read(athletes)).items[0];
      assert.ok(proposal && proposal.cardId !== initial.items[0]?.cardId);
      const home = await readMemberHome(
        {
          groups: async () => [
            { kind: "HOOMA", targetId: f.community.id, name: "Community fixture" },
            { kind: "ATHLETES", targetId: f.athletes.id, name: "Athletes fixture" },
          ],
          events: { listSharedPlayBoard: async () => [] },
          pitch: service,
          rides: { listCommunityBoardRequests: async () => ({ items: [], nextCursor: null }) },
          arena: { listMine: async () => ({ items: [], nextCursor: null }) },
        },
        f.mate.id,
        new Date("2030-03-04T08:00:00Z"),
      );
      assert.equal(home.partial, false);
      assert.equal(home.items.length, 1, "Home lists this booking once across the two shares");
      assert.equal(home.items[0]?.sourceId, initial.items[0]?.cardId);
      assert.equal(home.items[0]?.href, `/pitch/${f.place.id}`);
      assert.ok(
        !JSON.stringify(home).includes(f.booking.id),
        "Home does not expose the booking key",
      );
      assert.equal(proposal.proposal?.canPromote, false);
      assert.equal(proposal.proposal?.myStatus, null);

      await db.pitchBooking.update({
        where: { id: f.booking.id },
        data: { confirmedAt: new Date("2030-03-04T08:00:00Z"), paymentStatus: "PAID" },
      });
      await db.playEventDetails.update({
        where: { eventId: link.id },
        data: { visibility: "OPEN" },
      });
      const confirmed = (await read(community)).items[0];
      assert.equal(confirmed?.state, "CONFIRMED");
      assert.equal(confirmed?.playEventId, link.id);
      await db.place.update({
        where: { id: f.place.id },
        data: { archivedAt: new Date("2030-03-04T09:00:00Z") },
      });
      assert.equal((await read(community)).items[0]?.coverUrl, null);
      assert.equal((await read(athletes)).items[0]?.coverUrl, null);

      for (const at of ["2030-03-04T09:00:00Z", "2030-03-04T09:30:00Z"]) {
        for (const target of [community, athletes]) {
          assert.deepEqual(
            await f.service(at).listBoardCards(f.mate.id, target.targetType, target.targetId),
            { items: [] },
          );
        }
      }
      const ongoing = f.service("2030-03-04T09:30:00Z");
      assert.equal(
        (await ongoing.listGroupCards(f.mate.id, "COMMUNITY", f.community.id)).items.length,
        1,
      );
      const retained = await db.pitchBooking.findUniqueOrThrow({ where: { id: f.booking.id } });
      assert.equal(retained.status, "ACTIVE");
      assert.equal(retained.paymentStatus, "PAID");
      await db.pitchBooking.update({ where: { id: f.booking.id }, data: { status: "CANCELLED" } });
      assert.deepEqual(await read(community), { items: [] });
      assert.deepEqual(await read(athletes), { items: [] });
      await db.pitchBooking.update({ where: { id: f.booking.id }, data: { status: "ACTIVE" } });
      for (const target of [community, athletes]) {
        assert.equal((await read(target)).items.length, 1);
        await service.stopSharingWithGroup(f.booker.id, f.booking.id, target);
        assert.deepEqual(await read(target), { items: [] });
      }
    });
    await withPitchReads(service, f.stranger.id, async (base) => {
      for (const target of [community, athletes]) {
        const refused = await fetch(path(base, target));
        assert.equal(refused.status, 403);
        const body = await refused.json();
        assert.deepEqual(Object.keys(body), ["error"]);
        assert.equal(body.error.code, "PITCH_SHARE_TARGET_MEMBER_REQUIRED");
      }
    });
  } finally {
    await db.event.deleteMany({ where: { pitchBookingId: f.booking.id } });
    await f.cleanup();
  }
});

test("Pitch board orders by booking start and card ID before taking 50", async () => {
  const f = await fixture();
  const extra: string[] = [];
  let tieResourceId: string | undefined;
  try {
    const start = f.booking.startsAt.getTime();
    const hour = 3_600_000;
    const tieResource = await db.pitchResource.create({
      data: {
        pitchCapabilityId: f.resource.pitchCapabilityId,
        name: "Second field",
        format: f.resource.format,
        surfaceType: f.resource.surfaceType,
        environment: f.resource.environment,
      },
    });
    tieResourceId = tieResource.id;
    const bookings = await db.pitchBooking.createManyAndReturn({
      data: Array.from({ length: 50 }, (_, index) => ({
        resourceId: index === 0 ? tieResource.id : f.resource.id,
        bookedByUserId: f.booker.id,
        startsAt: new Date(start + index * hour),
        endsAt: new Date(start + (index + 1) * hour),
        durationMinutes: 60,
        quotedPriceMinor: 0,
        quotedCurrency: "TND",
        idempotencyKey: `0f1c2d3e-4a5b-4c6d-8e7f-${String(index).padStart(12, "0")}`,
      })),
      select: { id: true, startsAt: true },
    });
    extra.push(...bookings.map(({ id }) => id));
    const bookingTimes = new Map(bookings.map((booking) => [booking.id, booking.startsAt]));
    bookingTimes.set(f.booking.id, f.booking.startsAt);
    const latest = bookings.find(({ startsAt }) => startsAt.getTime() === start + 49 * hour);
    assert.ok(latest);

    // A synthetic legacy pin and the newest placement both favor the furthest booking.
    const shares = await db.pitchBookingShareTarget.createManyAndReturn({
      data: [...bookingTimes].map(([bookingId, startsAt]) => ({
        bookingId,
        targetType: "COMMUNITY",
        targetId: f.community.id,
        createdByUserId: f.booker.id,
        createdAt: new Date(startsAt.getTime() - 10 * 24 * hour),
        pinnedAt: bookingId === latest.id ? new Date(startsAt.getTime() - 9 * 24 * hour) : null,
      })),
      select: { id: true, bookingId: true },
    });
    const expected = shares.map(({ id, bookingId }) => {
      const startsAt = bookingTimes.get(bookingId);
      assert.ok(startsAt);
      return { id, startsAt: startsAt.toISOString() };
    });
    expected.sort(
      (left, right) => left.startsAt.localeCompare(right.startsAt) || (left.id < right.id ? -1 : 1),
    );
    const board = await f.service().listBoardCards(f.mate.id, "COMMUNITY", f.community.id);
    assert.deepEqual(
      board.items.map(({ cardId, startsAt }) => ({ id: cardId, startsAt })),
      expected.slice(0, 50),
    );
    assert.equal(
      board.items.some(
        ({ cardId }) => cardId === shares.find(({ bookingId }) => bookingId === latest.id)?.id,
      ),
      false,
    );
    const legacy = await f.service().listGroupCards(f.mate.id, "COMMUNITY", f.community.id);
    assert.equal(
      legacy.items[0]?.cardId,
      shares.find(({ bookingId }) => bookingId === latest.id)?.id,
    );
    assert.equal(legacy.canPin, false);
  } finally {
    await db.pitchBookingShareTarget.deleteMany({ where: { bookingId: { in: extra } } });
    await db.pitchBooking.deleteMany({ where: { id: { in: extra } } });
    if (tieResourceId) await db.pitchResource.delete({ where: { id: tieResourceId } });
    await f.cleanup();
  }
});

test("cards disappear when sharing stops, the reservation is cancelled, or the game has ended", async () => {
  const f = await fixture();
  try {
    const team = { targetType: "TEAM", targetId: f.team.id } as const;
    await f.service().shareWithGroup(f.booker.id, f.booking.id, team);
    assert.equal((await f.service().listGroupCards(f.mate.id, "TEAM", f.team.id)).items.length, 1);

    assert.equal(
      (await f.service("2030-03-04T10:00:00Z").listGroupCards(f.mate.id, "TEAM", f.team.id)).items
        .length,
      0,
      "an ended game is no longer shown",
    );

    await db.pitchBooking.update({ where: { id: f.booking.id }, data: { status: "CANCELLED" } });
    assert.equal((await f.service().listGroupCards(f.mate.id, "TEAM", f.team.id)).items.length, 0);
    await assert.rejects(
      f.service().shareWithGroup(f.booker.id, f.booking.id, team),
      code("PITCH_BOOKING_NOT_SHAREABLE"),
    );

    await db.pitchBooking.update({ where: { id: f.booking.id }, data: { status: "ACTIVE" } });
    await f.service().stopSharingWithGroup(f.booker.id, f.booking.id, team);
    assert.equal((await f.service().listGroupCards(f.mate.id, "TEAM", f.team.id)).items.length, 0);
  } finally {
    await f.cleanup();
  }
});

test("a team coach pins up to three upcoming games to the top of the Team page; others cannot pin", async () => {
  const f = await fixture();
  const extra: string[] = [];
  try {
    await db.teamResponsibilityAssignment.create({
      data: { teamId: f.team.id, userId: f.booker.id, role: "COACH" },
    });
    const team = { targetType: "TEAM", targetId: f.team.id } as const;
    await f.service().shareWithGroup(f.booker.id, f.booking.id, team);
    const first = (await f.service().listGroupCards(f.mate.id, "TEAM", f.team.id)).items[0]!;
    assert.equal(first.pinned, false);
    assert.equal((await f.service().listGroupCards(f.mate.id, "TEAM", f.team.id)).canPin, false);
    assert.equal((await f.service().listGroupCards(f.booker.id, "TEAM", f.team.id)).canPin, true);

    await assert.rejects(
      f.service().pinCard(f.mate.id, "TEAM", f.team.id, first.cardId),
      code("PITCH_PIN_NOT_ALLOWED"),
    );
    await assert.rejects(
      f.service().pinCard(f.booker.id, "COMMUNITY", f.community.id, first.cardId),
      code("PITCH_PIN_NOT_ALLOWED"),
      "only Team pages can pin",
    );

    // three more later reservations to hit the limit
    for (let index = 0; index < 3; index++) {
      const booking = await db.pitchBooking.create({
        data: {
          resourceId: f.booking.resourceId,
          bookedByUserId: f.booker.id,
          startsAt: new Date(`2030-03-0${5 + index}T09:00:00Z`),
          endsAt: new Date(`2030-03-0${5 + index}T10:00:00Z`),
          durationMinutes: 60,
          quotedPriceMinor: 0,
          quotedCurrency: "TND",
          idempotencyKey: `0f1c2d3e-4a5b-4c6d-8e7f-0000000001${index}0`,
          callbackPhone: "+21620123456",
          confirmedAt: new Date("2030-02-01T00:00:00Z"),
        },
      });
      extra.push(booking.id);
      await f.service().shareWithGroup(f.booker.id, booking.id, team);
    }
    const ordered = (await f.service().listGroupCards(f.booker.id, "TEAM", f.team.id)).items;
    assert.equal(ordered.length, 4);
    // pin the latest, then two more
    await f.service().pinCard(f.booker.id, "TEAM", f.team.id, ordered[3]!.cardId);
    await f.service().pinCard(f.booker.id, "TEAM", f.team.id, ordered[3]!.cardId); // idempotent
    await f.service().pinCard(f.booker.id, "TEAM", f.team.id, ordered[2]!.cardId);
    await f.service().pinCard(f.booker.id, "TEAM", f.team.id, ordered[1]!.cardId);
    await assert.rejects(
      f.service().pinCard(f.booker.id, "TEAM", f.team.id, ordered[0]!.cardId),
      code("PITCH_PIN_LIMIT"),
    );
    const afterPins = (await f.service().listGroupCards(f.mate.id, "TEAM", f.team.id)).items;
    assert.deepEqual(
      afterPins.map((card) => card.pinned),
      [true, true, true, false],
      "pinned cards come first, soonest first",
    );
    await f.service().unpinCard(f.booker.id, "TEAM", f.team.id, ordered[3]!.cardId);
    await f.service().pinCard(f.booker.id, "TEAM", f.team.id, ordered[0]!.cardId);
    // a cancelled reservation drops its card and frees its pin
    await db.pitchBooking.update({ where: { id: extra[0]! }, data: { status: "CANCELLED" } });
    const live = (await f.service().listGroupCards(f.mate.id, "TEAM", f.team.id)).items;
    assert.equal(live.length, 3);
  } finally {
    await db.pitchBookingShareTarget.deleteMany({ where: { bookingId: { in: extra } } });
    await db.pitchBooking.deleteMany({ where: { id: { in: extra } } });
    await db.teamResponsibilityAssignment.deleteMany({ where: { teamId: f.team.id } });
    await f.cleanup();
  }
});

test("Athletes members answer a proposal card and only the Founder promotes it to the Calendar once", async () => {
  const f = await fixture();
  try {
    const athletes = { targetType: "ATHLETES", targetId: f.athletes.id } as const;
    await f.service().shareWithGroup(f.booker.id, f.booking.id, athletes);
    const read = async (userId: string) =>
      (await f.service().listGroupCards(userId, "ATHLETES", f.athletes.id)).items[0]!;
    const card = await read(f.mate.id);
    assert.deepEqual(card.proposal, {
      counts: { going: 0, maybe: 0, notGoing: 0 },
      myStatus: null,
      promotedEntryId: null,
      canPromote: false,
    });
    assert.equal((await read(f.booker.id)).proposal?.canPromote, true, "the Founder can promote");

    await f.service().answerProposal(f.mate.id, f.athletes.id, card.cardId, "GOING");
    await f.service().answerProposal(f.mate.id, f.athletes.id, card.cardId, "MAYBE");
    const answered = await read(f.mate.id);
    assert.deepEqual(answered.proposal?.counts, { going: 0, maybe: 1, notGoing: 0 });
    assert.equal(answered.proposal?.myStatus, "MAYBE");
    const board = async (userId: string) =>
      (await f.service().listBoardCards(userId, "ATHLETES", f.athletes.id)).items[0];
    assert.deepEqual((await board(f.mate.id))?.proposal, answered.proposal);
    assert.equal((await board(f.booker.id))?.proposal?.canPromote, true);
    await assert.rejects(
      f.service().answerProposal(f.stranger.id, f.athletes.id, card.cardId, "GOING"),
      code("PITCH_SHARE_TARGET_MEMBER_REQUIRED"),
    );
    await assert.rejects(
      f.service().promoteProposal(f.mate.id, f.athletes.id, card.cardId),
      code("PITCH_PROMOTE_NOT_ALLOWED"),
    );

    const [first, second] = await Promise.all([
      f.service().promoteProposal(f.booker.id, f.athletes.id, card.cardId),
      f.service().promoteProposal(f.booker.id, f.athletes.id, card.cardId),
    ]);
    assert.equal(first.entryId, second.entryId, "concurrent promotion creates one entry");
    assert.equal(f.created.length, 1);
    const promoted = await read(f.mate.id);
    assert.equal(promoted.proposal?.promotedEntryId, first.entryId);
    assert.equal((await board(f.mate.id))?.proposal?.promotedEntryId, first.entryId);
    assert.equal((await board(f.booker.id))?.proposal?.canPromote, false);
    assert.equal((await read(f.booker.id)).proposal?.canPromote, false);
    await assert.rejects(
      f.service().answerProposal(f.mate.id, f.athletes.id, card.cardId, "GOING"),
      code("PITCH_PROPOSAL_PROMOTED"),
    );
    await assert.rejects(
      f.service().promoteProposal(f.booker.id, f.athletes.id, "missing-card"),
      code("PITCH_CARD_NOT_FOUND"),
    );
  } finally {
    await f.cleanup();
  }
});
