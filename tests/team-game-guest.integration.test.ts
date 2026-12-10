import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { PrismaTeamGameGuestRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-guest.repository.js";
import { TeamGameGuestService } from "../apps/api/src/modules/teams/application/team-game-guest.service.js";
import { TeamGameError } from "../apps/api/src/modules/teams/application/team-game.error.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();

test("guest invites join as GUEST participants only when the invitee accepts", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const home = await db.team.create({
    data: { slug: `gi-h-${suffix}`, name: "Guest Home", createdByUserId: homeCoach.id },
  });
  const away = await db.team.create({
    data: { slug: `gi-a-${suffix}`, name: "Guest Away", createdByUserId: awayCoach.id },
  });
  await makeTeamMatchReady(db, home.id, homeCoach.id);
  await makeTeamMatchReady(db, away.id, awayCoach.id);
  const guest = await db.user.create({ data: {} });
  const username = `guest_${suffix}`;
  await db.userPresentation.create({
    data: { userId: guest.id, username, displayName: "Guest Player" },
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
  const service = new TeamGameGuestService(new PrismaTeamGameGuestRepository(db), {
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
    await code(() => service.invite(awayCoach.id, game.id, "HOME", username)),
    "TEAM_GAME_NOT_FOUND",
  );
  assert.equal(
    await code(() => service.invite(homeCoach.id, game.id, "HOME", "nobody-here")),
    "TEAM_GAME_GUEST_NOT_FOUND",
  );
  assert.deepEqual(await service.invite(homeCoach.id, game.id, "HOME", username.toUpperCase()), {
    invited: true,
  });
  assert.deepEqual(await service.invite(homeCoach.id, game.id, "HOME", username), {
    invited: false,
  });
  assert.equal(
    await db.teamGameParticipant.count({ where: { gameId: game.id, userId: guest.id } }),
    0,
  );
  const [incoming] = await service.incoming(guest.id);
  assert.equal(incoming?.teamName, "Guest Home");

  const [pending] = await service.listForGame(homeCoach.id, game.id, "HOME");
  assert.equal(
    await code(() => service.respond(awayCoach.id, pending!.id, true)),
    "TEAM_GAME_GUEST_INVITE_NOT_FOUND",
  );
  assert.deepEqual(await service.respond(guest.id, pending!.id, true), { status: "ACCEPTED" });
  const participant = await db.teamGameParticipant.findFirstOrThrow({
    where: { gameId: game.id, userId: guest.id },
  });
  assert.equal(participant.source, "GUEST");
  assert.equal(participant.side, "HOME");
  assert.equal(participant.teamPlayerId, null);
  assert.equal(
    await code(() => service.respond(guest.id, pending!.id, true)),
    "TEAM_GAME_GUEST_INVITE_CLOSED",
  );
  assert.equal(
    await code(() => service.invite(homeCoach.id, game.id, "HOME", username)),
    "TEAM_GAME_GUEST_IN_SQUAD",
  );
  assert.equal(
    await code(() => service.invite(awayCoach.id, game.id, "AWAY", username)),
    "TEAM_GAME_PLAYER_ON_OTHER_SIDE",
  );

  await db.teamGameParticipant.update({
    where: { id: participant.id },
    data: { removedAt: new Date() },
  });
  assert.deepEqual(await service.invite(homeCoach.id, game.id, "HOME", username), {
    invited: true,
  });
  const [again] = await service.listForGame(homeCoach.id, game.id, "HOME");
  assert.deepEqual(await service.cancel(homeCoach.id, again!.id), { cancelled: true });
  assert.equal(
    await code(() => service.respond(guest.id, again!.id, false)),
    "TEAM_GAME_GUEST_INVITE_CLOSED",
  );
  assert.deepEqual(await service.invite(homeCoach.id, game.id, "HOME", username), {
    invited: true,
  });
  const [last] = await service.listForGame(homeCoach.id, game.id, "HOME");
  assert.deepEqual(await service.respond(guest.id, last!.id, true), { status: "ACCEPTED" });
  assert.equal(
    (await db.teamGameParticipant.findUniqueOrThrow({ where: { id: participant.id } })).removedAt,
    null,
  );
});
