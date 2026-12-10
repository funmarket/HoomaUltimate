import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { TeamDisciplineError } from "../apps/api/src/modules/teams/application/team-discipline.error.js";
import { TeamDisciplineService } from "../apps/api/src/modules/teams/application/team-discipline.service.js";
import { PrismaTeamDisciplineRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-discipline.repository.js";
import { TEAM_ROOM_SUSPENSION_DAYS } from "../apps/api/src/modules/teams/domain/team-discipline-policy.js";

const db = getDatabaseClient();
const DAY = 24 * 60 * 60 * 1000;

test("two Yellow Cards in one Team produce one Red and a Team Room suspension only, safely under concurrency", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const coach = await db.user.create({ data: {} });
  const player = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const makeTeam = (label: string) =>
    db.team.create({
      data: {
        slug: `dc-${label}-${suffix}`,
        name: `Discipline ${label}`,
        createdByUserId: coach.id,
      },
    });
  const teamA = await makeTeam("a");
  const teamB = await makeTeam("b");
  for (const team of [teamA, teamB])
    await db.teamPlayer.create({ data: { teamId: team.id, userId: player.id, positions: [] } });

  let now = new Date();
  const service = new TeamDisciplineService(
    new PrismaTeamDisciplineRepository(db),
    {
      canViewTeam: async (userId) => userId === coach.id || userId === player.id,
      requireCoach: async (userId) => {
        if (userId !== coach.id)
          throw new TeamDisciplineError(403, "TEAM_COACH_REQUIRED", "Coach required");
      },
    },
    () => now,
  );
  const code = (run: () => Promise<unknown>) =>
    run().then(
      () => "OK",
      (error: { code?: string }) => error.code,
    );

  assert.equal(
    await code(() => service.issueYellow(player.id, teamA.id, player.id, { reason: "x" })),
    "TEAM_COACH_REQUIRED",
  );
  assert.equal(
    await code(() => service.issueYellow(coach.id, teamA.id, outsider.id, { reason: "x" })),
    "TEAM_DISCIPLINE_NOT_ACTIVE_PLAYER",
  );

  const first = await service.issueYellow(coach.id, teamA.id, player.id, { reason: "late tackle" });
  assert.equal(first.red, null);
  assert.equal(await service.teamRoomSuspendedUntil(teamA.id, player.id), null);

  // Another Team's Yellow never counts toward this Team's Red.
  assert.equal(
    (await service.issueYellow(coach.id, teamB.id, player.id, { reason: "b" })).red,
    null,
  );

  // Two concurrent Yellows on teamA: exactly one produces the Red, nothing double-counts.
  const concurrent = await Promise.all([
    service.issueYellow(coach.id, teamA.id, player.id, { reason: "c1" }),
    service.issueYellow(coach.id, teamA.id, player.id, { reason: "c2" }),
  ]);
  assert.equal(concurrent.filter((result) => result.red).length, 1);
  const reds = await db.teamDisciplineCard.findMany({
    where: { teamId: teamA.id, userId: player.id, kind: "RED" },
  });
  assert.equal(reds.length, 1);
  assert.equal(
    reds[0]!.suspendedUntil!.getTime() - reds[0]!.createdAt.getTime(),
    TEAM_ROOM_SUSPENSION_DAYS * DAY,
  );
  // 3 Yellows total on teamA: two paired into the Red, one still open.
  const open = await db.teamDisciplineCard.count({
    where: { teamId: teamA.id, userId: player.id, kind: "YELLOW", consumedByRedId: null },
  });
  assert.equal(open, 1);

  const until = await service.teamRoomSuspendedUntil(teamA.id, player.id);
  assert.ok(until);
  assert.equal(await service.teamRoomSuspendedUntil(teamB.id, player.id), null);
  assert.equal(
    await code(() => service.requireTeamRoomAccess(player.id, teamA.id)),
    "TEAM_ROOM_SUSPENDED",
  );
  assert.equal(await code(() => service.requireTeamRoomAccess(player.id, teamB.id)), "OK");

  // Suspension ends by itself; history stays.
  now = new Date(until!.getTime() + 1000);
  assert.equal(await service.teamRoomSuspendedUntil(teamA.id, player.id), null);

  // Corrections void rather than delete; voiding the Red lifts a live suspension.
  now = new Date();
  const red = reds[0]!;
  assert.equal(
    await code(() => service.voidCard(player.id, teamA.id, red.id, "n/a")),
    "TEAM_COACH_REQUIRED",
  );
  await service.voidCard(coach.id, teamA.id, red.id, "issued in error");
  assert.equal(
    await code(() => service.voidCard(coach.id, teamA.id, red.id, "again")),
    "TEAM_DISCIPLINE_CARD_ALREADY_VOIDED",
  );
  assert.equal(await service.teamRoomSuspendedUntil(teamA.id, player.id), null);
  assert.equal(
    await db.teamDisciplineCard.count({ where: { teamId: teamA.id, userId: player.id } }),
    4,
  );

  // Players read only their own history; the coach reads everything.
  assert.ok(
    (await service.history(player.id, teamA.id)).cards.every((card) => card.userId === player.id),
  );
});

test("voiding a Yellow Card that produced a Red lifts that Red and its suspension", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const coach = await db.user.create({ data: {} });
  const player = await db.user.create({ data: {} });
  const team = await db.team.create({
    data: { slug: `dv-${suffix}`, name: "Discipline void", createdByUserId: coach.id },
  });
  await db.teamPlayer.create({ data: { teamId: team.id, userId: player.id, positions: [] } });
  const service = new TeamDisciplineService(new PrismaTeamDisciplineRepository(db), {
    canViewTeam: async () => true,
    requireCoach: async (userId) => {
      if (userId !== coach.id)
        throw new TeamDisciplineError(403, "TEAM_COACH_REQUIRED", "Coach required");
    },
  });
  await service.issueYellow(coach.id, team.id, player.id, { reason: "one" });
  const second = await service.issueYellow(coach.id, team.id, player.id, { reason: "two" });
  assert.ok(second.red);
  assert.ok(await service.teamRoomSuspendedUntil(team.id, player.id));

  await service.voidCard(coach.id, team.id, second.yellow.id, "wrong player");
  assert.equal(await service.teamRoomSuspendedUntil(team.id, player.id), null);
  const red = await db.teamDisciplineCard.findUniqueOrThrow({ where: { id: second.red!.id } });
  assert.ok(red.voidedAt);
  assert.equal(red.voidedByUserId, coach.id);
  assert.equal(await db.teamDisciplineCard.count({ where: { teamId: team.id } }), 3);
});
