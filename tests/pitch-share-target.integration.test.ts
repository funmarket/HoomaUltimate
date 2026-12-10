import assert from "node:assert/strict";
import test from "node:test";
import { pitchGroupBookingCardsSchema } from "@hooma/contracts/pitch";
import { getDatabaseClient } from "@hooma/database";
import { createPitchShareTargetMembership } from "../apps/api/src/bootstrap/pitch-share-target-membership.js";
import { AthletesContentAuthorization } from "../apps/api/src/modules/athletes/application/athletes-content-authorizer.js";
import { PrismaAthletesRepository } from "../apps/api/src/modules/athletes/infrastructure/prisma-athletes.repository.js";
import { CommunityService } from "../apps/api/src/modules/communities/application/community.service.js";
import { PrismaCommunityRepository } from "../apps/api/src/modules/communities/infrastructure/prisma-community.repository.js";
import { PitchShareTargetService } from "../apps/api/src/modules/pitch/application/pitch-share-target.service.js";
import { PrismaPitchShareTargetRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-share-target.repository.js";
import { PrismaEventPitchLinkReader } from "../apps/api/src/modules/events/infrastructure/prisma-event-pitch-link.reader.js";
import { TeamService } from "../apps/api/src/modules/teams/application/team.service.js";
import { PrismaTeamRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team.repository.js";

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
