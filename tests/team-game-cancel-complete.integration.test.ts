import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamGameLifecycleRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-lifecycle.repository.js";
import { TeamGameLifecycleService } from "../apps/api/src/modules/teams/application/team-game-lifecycle.service.js";
import { completeFinishedTeamGames } from "../apps/worker/src/teams/team-game-completion.js";
import { TeamGameError } from "../apps/api/src/modules/teams/application/team-game.error.js";

const db = getDatabaseClient();

test("a Coach cancels an unstarted game, closing its proposals and invitations; finished games complete on their own", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const bystander = await db.user.create({ data: {} });
  const home = await db.team.create({
    data: { slug: `lc-h-${suffix}`, name: "Life Home", createdByUserId: homeCoach.id },
  });
  const away = await db.team.create({
    data: { slug: `lc-a-${suffix}`, name: "Life Away", createdByUserId: awayCoach.id },
  });
  const makeGame = async (data: { scheduledAt: Date | null; endsAt?: Date }) => {
    const challenge = await db.teamChallenge.create({
      data: {
        challengerTeamId: home.id,
        challengedTeamId: away.id,
        createdByUserId: homeCoach.id,
        format: "FIVE_V_FIVE",
      },
    });
    return db.teamGame.create({
      data: {
        challengeId: challenge.id,
        format: "FIVE_V_FIVE",
        homeTeamId: home.id,
        awayTeamId: away.id,
        status: data.scheduledAt ? "CONFIRMED" : "SCHEDULING",
        scheduledAt: data.scheduledAt,
        endsAt: data.endsAt ?? null,
      },
    });
  };
  const HOUR = 60 * 60 * 1000;
  const unstarted = await makeGame({ scheduledAt: new Date(Date.now() + 24 * HOUR) });
  const started = await makeGame({ scheduledAt: new Date(Date.now() - HOUR) });
  const proposal = await db.teamGameScheduleProposal.create({
    data: {
      gameId: unstarted.id,
      proposedByTeamId: home.id,
      proposedByUserId: homeCoach.id,
      startsAt: new Date(Date.now() + 48 * HOUR),
      endsAt: new Date(Date.now() + 49 * HOUR),
    },
  });
  const guest = await db.user.create({ data: {} });
  const invite = await db.teamGameGuestInvite.create({
    data: {
      gameId: unstarted.id,
      teamId: home.id,
      side: "HOME",
      invitedUserId: guest.id,
      invitedByUserId: homeCoach.id,
    },
  });

  const coachOf = new Map([
    [home.id, homeCoach.id],
    [away.id, awayCoach.id],
  ]);
  const service = new TeamGameLifecycleService(new PrismaTeamGameLifecycleRepository(db), {
    canViewTeam: async (userId, teamId) =>
      coachOf.get(teamId) === userId || userId === bystander.id,
    requireCoach: async (userId, teamId) => {
      if (coachOf.get(teamId) !== userId)
        throw new TeamGameError(403, "TEAM_COACH_REQUIRED", "Coach required");
    },
  });
  const code = (run: () => Promise<unknown>) =>
    run().then(
      () => "OK",
      (error: { code?: string }) => error.code,
    );

  assert.equal(await code(() => service.cancel(bystander.id, unstarted.id)), "TEAM_COACH_REQUIRED");
  assert.equal(await code(() => service.cancel(homeCoach.id, started.id)), "TEAM_GAME_STARTED");
  assert.deepEqual(await service.cancel(awayCoach.id, unstarted.id), { cancelled: true });
  assert.equal(
    (await db.teamGame.findUniqueOrThrow({ where: { id: unstarted.id } })).status,
    "CANCELLED",
  );
  assert.equal(
    (await db.teamGameScheduleProposal.findUniqueOrThrow({ where: { id: proposal.id } })).status,
    "WITHDRAWN",
  );
  assert.equal(
    (await db.teamGameGuestInvite.findUniqueOrThrow({ where: { id: invite.id } })).status,
    "CANCELLED",
  );
  assert.equal(await code(() => service.cancel(homeCoach.id, unstarted.id)), "TEAM_GAME_CLOSED");

  const status = async (id: string) =>
    (await db.teamGame.findUniqueOrThrow({ where: { id } })).status;
  // Completion follows the shared matchday window: kickoff (or end) plus the close delay.
  const finished = await makeGame({ scheduledAt: new Date(Date.now() - 10 * HOUR) });
  const stillOpen = await makeGame({
    scheduledAt: new Date(Date.now() - 10 * HOUR),
    endsAt: new Date(Date.now() - 2 * HOUR),
  });
  // A reschedule accepted between the Worker's read and write must keep the game open.
  await db.teamGame.update({
    where: { id: finished.id },
    data: { scheduledAt: new Date(Date.now() + 5 * HOUR) },
  });
  await completeFinishedTeamGames(db);
  assert.equal(await status(finished.id), "CONFIRMED");
  await db.teamGame.update({
    where: { id: finished.id },
    data: { scheduledAt: new Date(Date.now() - 10 * HOUR) },
  });
  await completeFinishedTeamGames(db);
  const status = async (id: string) =>
    (await db.teamGame.findUniqueOrThrow({ where: { id } })).status;
  assert.equal(await status(finished.id), "COMPLETED");
  assert.equal(await status(stillOpen.id), "CONFIRMED");
  assert.equal(await status(started.id), "CONFIRMED");
  assert.equal(await status(unstarted.id), "CANCELLED");
});
