import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@hooma/database";
import { PrismaPrivateRefereeFixture } from "../../apps/api/src/modules/officiating/infrastructure/prisma-private-referee-fixture.js";

/** Create isolated canonical fixture rows; no fixture data is written outside the test database. */
export async function refereeCenterFixtures(
  db: PrismaClient,
  referee: string,
  organizer: string,
  when: Date,
) {
  const suffix = randomUUID().slice(0, 8);
  const frozenRules = { kickedOffAt: when, rulesRevision: 1, periodSeconds: 2700 };
  const assignment = (status: "PENDING" | "ACTIVE" | "REVOKED", officialUserId = referee) => ({
    create: {
      status,
      officialUserId,
      appointedByUserId: organizer,
      respondedAt: status === "PENDING" ? null : when,
    },
  });
  const confirmedReport = {
    create: {
      status: "CONFIRMED" as const,
      submittedByUserId: referee,
      submittedAt: when,
      confirmedByUserId: organizer,
      confirmedAt: when,
      boardRevision: 8,
      homeScore: 2,
      awayScore: 1,
      firstHalfStoppageSeconds: 5,
      secondHalfStoppageSeconds: 0,
      eventCount: 3,
      factsDigest: "a".repeat(64),
    },
  };

  const fixtures = new PrismaPrivateRefereeFixture(db);
  const privateInput = {
    homeName: "Private Lions",
    awayName: "Private Stars",
    scheduledAt: when.toISOString(),
    home: [{ nickname: "Home starter", role: "STARTER" as const }],
    away: [{ nickname: "Away starter", role: "STARTER" as const }],
    consentAttested: true as const,
  };
  const owned = await fixtures.create(referee, privateInput);
  const privateHistory = await fixtures.create(referee, {
    ...privateInput,
    homeName: "Private history",
  });
  const neverVisible = await fixtures.create(organizer, {
    ...privateInput,
    homeName: "Other account secret",
  });
  await db.officiatingPrivateFixture.update({
    where: { id: privateHistory.id },
    data: {
      completedAt: when,
      board: { update: { phase: "FULL_TIME", ...frozenRules, report: confirmedReport } },
    },
  });

  async function play(title: string, status: "PENDING" | "ACTIVE" | "REVOKED", startsAt = when) {
    const row = await db.event.create({
      data: {
        createdByUserId: organizer,
        type: "PLAY",
        title,
        startsAt,
        timezone: "UTC",
        playDetails: {
          create: { pitchType: "FIVE_A_SIDE", format: "FIVE_V_FIVE", visibility: "PRIVATE" },
        },
        officiatingMatch: { create: { enabled: true, assignments: assignment(status) } },
      },
      include: { officiatingMatch: { select: { id: true } } },
    });
    return row;
  }
  const invitation = await play("Play invitation", "PENDING");
  const upcoming = await play("Play accepted", "ACTIVE");
  const revoked = await play("Revoked confidential fixture", "REVOKED");
  const future = await play(
    "Later Play fixture",
    "ACTIVE",
    new Date(when.getTime() + 40 * 86_400_000),
  );

  const [home, away] = await Promise.all(
    ["Alpha", "Beta"].map((name) =>
      db.team.create({
        data: {
          slug: `center-${suffix}-${name.toLowerCase()}`,
          name,
          createdByUserId: organizer,
          badgeUrl: "/brand/hooma-pitch-stub.svg",
        },
      }),
    ),
  );
  const tournament = await db.tournament.create({
    data: {
      organizerUserId: organizer,
      name: "Center Cup",
      format: "FIVE_V_FIVE",
      maxTeams: 2,
      timezone: "UTC",
      status: "IN_PROGRESS",
    },
  });
  const entries = await Promise.all(
    [home, away].map(({ id }) =>
      db.tournamentEntry.create({
        data: {
          tournamentId: tournament.id,
          teamId: id,
          registeredByUserId: organizer,
          status: "ACCEPTED",
        },
      }),
    ),
  );
  async function tournamentFixture(
    position: number,
    phase: "FULL_TIME" | "READY",
    confirmed = false,
  ) {
    return db.tournamentMatch.create({
      data: {
        tournamentId: tournament.id,
        round: 1,
        position,
        scheduledAt: when,
        ...(position === 1 && { venue: { kind: "ADDRESS", address: "Center QA pitch address" } }),
        homeEntryId: entries[0]!.id,
        awayEntryId: entries[1]!.id,
        ...(confirmed && {
          completedAt: when,
          homeScore: 2,
          awayScore: 1,
          winnerEntryId: entries[0]!.id,
        }),
        officiating: {
          create: {
            enabled: true,
            phase,
            ...(phase === "FULL_TIME" && frozenRules),
            assignments: assignment("ACTIVE"),
            ...(confirmed && { report: confirmedReport }),
          },
        },
      },
      include: { officiating: { select: { id: true } } },
    });
  }
  const awaiting = await tournamentFixture(1, "FULL_TIME");
  const history = await tournamentFixture(2, "FULL_TIME", true);

  const challenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: home!.id,
      challengedTeamId: away!.id,
      format: "FIVE_V_FIVE",
      createdByUserId: organizer,
      status: "ACCEPTED",
    },
  });
  await db.teamResponsibilityAssignment.createMany({
    data: [
      { teamId: home!.id, userId: organizer, role: "COACH" },
      { teamId: away!.id, userId: referee, role: "COACH" },
    ],
  });
  const reviewer = await db.user.create({
    data: {
      presentation: {
        create: { username: `center-reviewer-${suffix}`, displayName: "Center reviewer" },
      },
    },
  });
  const game = await db.teamGame.create({
    data: {
      kind: "CHALLENGE",
      challengeId: challenge.id,
      homeTeamId: home!.id,
      awayTeamId: away!.id,
      format: "FIVE_V_FIVE",
      status: "CONFIRMED",
      scheduledAt: when,
      officiatingAgreement: {
        create: {
          refereeUserId: referee,
          reviewerUserId: reviewer.id,
          homeApprovedBy: organizer,
          awayApprovedBy: referee,
          frozenRoster: [
            { userId: organizer, side: "HOME", role: "STARTER" },
            { userId: referee, side: "AWAY", role: "STARTER" },
          ],
        },
      },
      officiatingMatch: {
        create: {
          enabled: true,
          phase: "FIRST_HALF",
          ...frozenRules,
          periodStartedAt: when,
          assignments: assignment("ACTIVE"),
        },
      },
    },
    include: { officiatingMatch: { select: { id: true } } },
  });

  async function cleanup() {
    const games = [invitation.id, upcoming.id, revoked.id, future.id];
    const privateGames = [owned.id, privateHistory.id, neverVisible.id];
    await db.$transaction([
      db.officiatingMatch.deleteMany({
        where: {
          OR: [
            { playEventId: { in: games } },
            { privateFixtureId: { in: privateGames } },
            { teamGameId: game.id },
            { tournamentMatchId: { in: [awaiting.id, history.id] } },
          ],
        },
      }),
      db.officiatingPrivateParticipant.deleteMany({ where: { fixtureId: { in: privateGames } } }),
      db.officiatingPrivateFixture.deleteMany({ where: { id: { in: privateGames } } }),
      db.event.deleteMany({ where: { id: { in: games } } }),
      db.teamGameOfficiatingAgreement.deleteMany({ where: { gameId: game.id } }),
      db.teamGame.deleteMany({ where: { id: game.id } }),
      db.teamChallenge.deleteMany({ where: { id: challenge.id } }),
      db.tournamentMatch.deleteMany({ where: { tournamentId: tournament.id } }),
      db.tournament.deleteMany({ where: { id: tournament.id } }),
      db.team.deleteMany({ where: { id: { in: [home!.id, away!.id] } } }),
      db.user.delete({ where: { id: reviewer.id } }),
    ]);
  }
  return {
    owned,
    privateHistory,
    neverVisible,
    invitation,
    upcoming,
    revoked,
    future,
    tournament,
    awaiting,
    history,
    game,
    cleanup,
  };
}
