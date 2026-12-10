import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { matchdayCheckInOpensAt } from "@hooma/domain/matchday";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { PrismaTeamGameCheckInRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-check-in.repository.js";
import { TeamGameCheckInService } from "../apps/api/src/modules/teams/application/team-game-check-in.service.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();

test("check-in opens 60 minutes before the confirmed kickoff, only for the squad, and is idempotent", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const home = await db.team.create({
    data: { slug: `ci-h-${suffix}`, name: "CI Home", createdByUserId: homeCoach.id },
  });
  const away = await db.team.create({
    data: { slug: `ci-a-${suffix}`, name: "CI Away", createdByUserId: awayCoach.id },
  });
  await makeTeamMatchReady(db, home.id, homeCoach.id);
  await makeTeamMatchReady(db, away.id, awayCoach.id);
  const challenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: home.id,
      challengedTeamId: away.id,
      createdByUserId: homeCoach.id,
      format: "FIVE_V_FIVE",
    },
  });
  await new PrismaTeamChallengeAcceptanceRepository(db).accept(
    challenge.id,
    challenge.createdByUserId,
  );
  const game = await db.teamGame.findFirstOrThrow({ where: { challengeId: challenge.id } });
  const squad = await db.teamGameParticipant.findMany({
    where: { gameId: game.id, side: "HOME" },
    orderBy: { selectedAt: "asc" },
  });
  const player = squad[0]!.userId;

  let now = new Date();
  const service = new TeamGameCheckInService(
    new PrismaTeamGameCheckInRepository(db),
    {
      canViewTeam: async (userId, teamId) =>
        teamId === home.id
          ? userId === homeCoach.id || squad.some((p) => p.userId === userId)
          : userId === awayCoach.id,
    },
    () => now,
  );

  const code = async (run: () => Promise<unknown>) =>
    run().then(
      () => "OK",
      (error: { code?: string }) => error.code,
    );

  // No confirmed kickoff yet.
  assert.equal(
    await code(() => service.checkIn(player, game.id, null)),
    "TEAM_GAME_CHECK_IN_NO_KICKOFF",
  );

  const kickoff = new Date(Date.now() + 3 * 60 * 60 * 1000);
  await db.teamGame.update({
    where: { id: game.id },
    data: {
      status: "CONFIRMED",
      scheduledAt: kickoff,
      endsAt: new Date(kickoff.getTime() + 3_600_000),
    },
  });

  assert.equal(
    await code(() => service.checkIn(player, game.id, null)),
    "TEAM_GAME_CHECK_IN_NOT_OPEN",
  );

  now = new Date(matchdayCheckInOpensAt(kickoff).getTime() + 1000);
  assert.equal(
    await code(() => service.checkIn(outsider.id, game.id, null)),
    "TEAM_GAME_NOT_IN_SQUAD",
  );
  assert.equal(await code(() => service.checkIn(squad[1]!.userId, game.id, null)), "OK");

  const first = await service.checkIn(player, game.id, { latitude: 47.9, longitude: 106.9 });
  const second = await service.checkIn(player, game.id, null);
  assert.equal(second.checkedInAt, first.checkedInAt, "repeat check-in keeps the first record");
  assert.equal(await db.teamGameCheckIn.count({ where: { gameId: game.id, userId: player } }), 1);

  const attendance = await service.attendance(awayCoach.id, game.id);
  assert.equal(attendance.open, true);
  assert.ok(attendance.checkedInUserIds.includes(player));
  assert.equal(await code(() => service.attendance(outsider.id, game.id)), "TEAM_GAME_NOT_FOUND");

  now = new Date(kickoff.getTime() + 2 * 3_600_000);
  assert.equal(
    await code(() => service.checkIn(player, game.id, null)),
    "TEAM_GAME_CHECK_IN_ENDED",
  );

  await db.teamGame.update({ where: { id: game.id }, data: { status: "CANCELLED" } });
  now = new Date(kickoff.getTime());
  assert.equal(
    await code(() => service.checkIn(player, game.id, null)),
    "TEAM_GAME_CHECK_IN_CLOSED_GAME",
  );
});
