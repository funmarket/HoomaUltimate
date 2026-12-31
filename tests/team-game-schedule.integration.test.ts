import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { matchdayCheckInOpensAt } from "@hooma/domain/matchday";
import { TeamError } from "../apps/api/src/modules/teams/domain/team-error.js";
import { TeamGameScheduleService } from "../apps/api/src/modules/teams/application/team-game-schedule.service.js";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { PrismaTeamGameScheduleRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-schedule.repository.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();
const HOUR = 3_600_000;

test("schedule proposals are mutual: the other Team confirms the kickoff, one proposal is open at a time", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const home = await db.team.create({
    data: { slug: `sc-h-${suffix}`, name: "Sched Home", createdByUserId: homeCoach.id },
  });
  const away = await db.team.create({
    data: { slug: `sc-a-${suffix}`, name: "Sched Away", createdByUserId: awayCoach.id },
  });
  await makeTeamMatchReady(db, home.id, homeCoach.id);
  await makeTeamMatchReady(db, away.id, awayCoach.id);
  const challenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: home.id,
      challengedTeamId: away.id,
      createdByUserId: homeCoach.id,
      format: "FIVE_V_FIVE",
      venueName: "Original challenge pitch",
      address: "Tunis address",
      venueCity: "Tunis",
      venueCountryCode: "TN",
    },
  });
  await new PrismaTeamChallengeAcceptanceRepository(db).accept(
    challenge.id,
    challenge.createdByUserId,
  );
  const game = await db.teamGame.findFirstOrThrow({ where: { challengeId: challenge.id } });
  assert.equal(game.status, "SCHEDULING");
  assert.equal(game.venueCity, "Tunis");
  assert.equal(game.venueCountryCode, "TN");

  const coachOf = new Map([
    [home.id, homeCoach.id],
    [away.id, awayCoach.id],
  ]);
  let now = new Date();
  const service = new TeamGameScheduleService(
    new PrismaTeamGameScheduleRepository(db),
    {
      canViewTeam: async (userId, teamId) => coachOf.get(teamId) === userId,
      requireManageSchedule: async (userId, teamId) => {
        if (coachOf.get(teamId) !== userId)
          throw new TeamError(403, "TEAM_GAME_NOT_FOUND", "Not allowed");
      },
    },
    () => now,
  );
  const code = (run: () => Promise<unknown>) =>
    run().then(
      () => "OK",
      (error: { code?: string }) => error.code,
    );
  const at = (hours: number) => new Date(Date.now() + hours * HOUR);
  const details = (startHours: number, endHours: number) => ({
    startsAt: at(startHours),
    endsAt: at(endHours),
    placeId: null,
    venueName: "Sukhbaatar pitch",
    address: "Prizren address",
    venueCity: "Prizren",
    venueCountryCode: "XK",
  });

  assert.equal(
    await code(() => service.propose(awayCoach.id, game.id, "HOME", details(48, 50))),
    "TEAM_GAME_NOT_FOUND",
  );
  assert.equal(
    await code(() => service.propose(homeCoach.id, game.id, "HOME", details(50, 48))),
    "TEAM_GAME_SCHEDULE_END_BEFORE_START",
  );
  assert.equal(
    await code(() => service.propose(homeCoach.id, game.id, "HOME", details(-2, 1))),
    "TEAM_GAME_SCHEDULE_START_IN_PAST",
  );

  const first = await service.propose(homeCoach.id, game.id, "HOME", details(48, 50));
  const second = await service.propose(homeCoach.id, game.id, "HOME", details(72, 74));
  const rows = await db.teamGameScheduleProposal.findMany({ where: { gameId: game.id } });
  assert.equal(rows.find((row) => row.id === first.id)?.status, "SUPERSEDED");
  assert.equal(rows.filter((row) => row.status === "PENDING").length, 1);

  // The proposing Team cannot confirm its own proposal; a superseded one cannot be answered.
  assert.equal(
    await code(() => service.accept(homeCoach.id, game.id, second.id)),
    "TEAM_GAME_NOT_FOUND",
  );
  assert.equal(
    await code(() => service.accept(awayCoach.id, game.id, first.id)),
    "TEAM_GAME_SCHEDULE_NOT_PENDING",
  );

  // Two simultaneous accepts: exactly one wins.
  const outcomes = await Promise.all([
    code(() => service.accept(awayCoach.id, game.id, second.id)),
    code(() => service.accept(awayCoach.id, game.id, second.id)),
  ]);
  assert.deepEqual(outcomes.sort(), ["OK", "TEAM_GAME_SCHEDULE_NOT_PENDING"]);
  const confirmed = await db.teamGame.findUniqueOrThrow({ where: { id: game.id } });
  assert.equal(confirmed.status, "CONFIRMED");
  assert.equal(
    confirmed.scheduledAt?.getTime(),
    second.startsAt === undefined ? 0 : new Date(second.startsAt).getTime(),
  );
  assert.equal(confirmed.venueName, "Sukhbaatar pitch");
  assert.equal(confirmed.venueCity, "Prizren");
  assert.equal(confirmed.venueCountryCode, "XK");
  assert.ok(matchdayCheckInOpensAt(confirmed.scheduledAt!) < confirmed.scheduledAt!);

  // A proposal can be declined or withdrawn, and a stale accept is refused.
  const third = await service.propose(awayCoach.id, game.id, "AWAY", details(96, 98));
  await service.decline(homeCoach.id, game.id, third.id);
  const fourth = await service.propose(awayCoach.id, game.id, "AWAY", details(100, 102));
  assert.equal(
    await code(() => service.withdraw(homeCoach.id, game.id, fourth.id)),
    "TEAM_GAME_NOT_FOUND",
  );
  await service.withdraw(awayCoach.id, game.id, fourth.id);
  const fifth = await service.propose(homeCoach.id, game.id, "HOME", details(1, 2));
  now = at(3);
  assert.equal(
    await code(() => service.accept(awayCoach.id, game.id, fifth.id)),
    "TEAM_GAME_SCHEDULE_STALE",
  );
});
