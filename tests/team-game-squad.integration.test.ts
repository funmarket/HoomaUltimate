import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { PrismaTeamGameSquadRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-squad.repository.js";
import { TeamGameSquadService } from "../apps/api/src/modules/teams/application/team-game-squad.service.js";
import { TeamGameError } from "../apps/api/src/modules/teams/application/team-game.error.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();

test("squad changes stay on the managed side, keep starters, and restore removed players", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const home = await db.team.create({
    data: { slug: `sq-h-${suffix}`, name: "Squad Home", createdByUserId: homeCoach.id },
  });
  const away = await db.team.create({
    data: { slug: `sq-a-${suffix}`, name: "Squad Away", createdByUserId: awayCoach.id },
  });
  await makeTeamMatchReady(db, home.id, homeCoach.id);
  await makeTeamMatchReady(db, away.id, awayCoach.id);
  const reserve = await db.user.create({ data: {} });
  await db.teamPlayer.create({ data: { teamId: home.id, userId: reserve.id, positions: [] } });
  const inactive = await db.user.create({ data: {} });
  await db.teamPlayer.create({
    data: { teamId: home.id, userId: inactive.id, positions: [], active: false },
  });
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
  const coachOf = new Map([
    [home.id, homeCoach.id],
    [away.id, awayCoach.id],
  ]);
  const service = new TeamGameSquadService(new PrismaTeamGameSquadRepository(db), {
    canViewTeam: async (userId, teamId) => coachOf.get(teamId) === userId,
    requireManageLineup: async (userId, teamId) => {
      if (coachOf.get(teamId) !== userId)
        throw new TeamGameError(403, "TEAM_CAPABILITY_REQUIRED", "Not allowed");
    },
  });
  const code = (run: () => Promise<unknown>) =>
    run().then(
      () => "OK",
      (error: { code?: string }) => error.code,
    );

  assert.equal(
    await code(() => service.addPlayer(awayCoach.id, game.id, "HOME", reserve.id)),
    "TEAM_GAME_NOT_FOUND",
  );
  assert.equal(
    await code(() => service.addPlayer(homeCoach.id, game.id, "HOME", inactive.id)),
    "TEAM_GAME_NOT_ACTIVE_PLAYER",
  );
  assert.deepEqual(await service.addPlayer(homeCoach.id, game.id, "HOME", reserve.id), {
    added: true,
  });
  assert.deepEqual(await service.addPlayer(homeCoach.id, game.id, "HOME", reserve.id), {
    added: false,
  });

  const starter = await db.teamGameFormationSlot.findFirstOrThrow({
    where: {
      isStarter: true,
      participantId: { not: null },
      formation: { gameId: game.id, side: "HOME", isCurrent: true },
    },
    include: { participant: true },
  });
  assert.equal(
    await code(() =>
      service.removePlayer(homeCoach.id, game.id, "HOME", starter.participant!.userId),
    ),
    "TEAM_GAME_PLAYER_IS_STARTER",
  );

  assert.deepEqual(await service.removePlayer(homeCoach.id, game.id, "HOME", reserve.id), {
    removed: true,
  });
  assert.equal(
    await code(() => service.removePlayer(homeCoach.id, game.id, "HOME", reserve.id)),
    "TEAM_GAME_NOT_IN_SQUAD",
  );
  assert.deepEqual(await service.addPlayer(homeCoach.id, game.id, "HOME", reserve.id), {
    added: true,
  });
  assert.equal(
    await db.teamGameParticipant.count({ where: { gameId: game.id, userId: reserve.id } }),
    1,
  );

  await db.teamGame.update({ where: { id: game.id }, data: { status: "CANCELLED" } });
  assert.equal(
    await code(() => service.removePlayer(homeCoach.id, game.id, "HOME", reserve.id)),
    "TEAM_GAME_CLOSED",
  );
});
