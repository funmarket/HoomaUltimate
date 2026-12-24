import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import type { TeamGameFormationInput } from "@hooma/contracts/team-games";
import { TeamError } from "../apps/api/src/modules/teams/domain/team-error.js";
import { TeamGameTacticsService } from "../apps/api/src/modules/teams/application/team-game-tactics.service.js";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { PrismaTeamGameTacticsRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-game-tactics.repository.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();

test("accepted Challenge games snapshot both lineups; each side is edited independently and read by both", async () => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const homeCoach = await db.user.create({ data: {} });
  const awayCoach = await db.user.create({ data: {} });
  const makeTeam = (label: string, owner: string) =>
    db.team.create({
      data: { slug: `tac-${label}-${suffix}`, name: `Tactics ${label}`, createdByUserId: owner },
    });
  const home = await makeTeam("home", homeCoach.id);
  const away = await makeTeam("away", awayCoach.id);
  const coachOf = new Map([
    [home.id, homeCoach.id],
    [away.id, awayCoach.id],
  ]);
  await makeTeamMatchReady(db, home.id, homeCoach.id);
  const [awayPlayerId] = await makeTeamMatchReady(db, away.id, awayCoach.id);
  const pictured = await db.teamPlayer.findUniqueOrThrow({ where: { id: awayPlayerId! } });
  await db.userPresentation.create({
    data: {
      userId: pictured.userId,
      username: `pictured${suffix}`,
      displayName: "Pictured",
      photoUrl: "/media/pictured.jpg",
    },
  });
  const challenge = await db.teamChallenge.create({
    data: {
      challengerTeamId: home.id,
      challengedTeamId: away.id,
      createdByUserId: homeCoach.id,
      format: "FIVE_V_FIVE",
    },
  });
  const service = new TeamGameTacticsService(new PrismaTeamGameTacticsRepository(db), {
    canViewTeam: async (userId, teamId) => coachOf.get(teamId) === userId,
    requireManageLineup: async (userId, teamId) => {
      if (coachOf.get(teamId) !== userId)
        throw new TeamError(403, "TEAM_CAPABILITY_REQUIRED", "Not allowed");
    },
  });

  try {
    const stranger = await db.user.create({ data: {} });
    await new PrismaTeamChallengeAcceptanceRepository(db).accept(
      challenge.id,
      challenge.createdByUserId,
    );
    const game = await db.teamGame.findFirstOrThrow({ where: { challengeId: challenge.id } });
    assert.equal(game.format, "FIVE_V_FIVE");

    const view = (await service.matchTactics(awayCoach.id, game.id)) as {
      editable: { HOME: boolean; AWAY: boolean };
      sides: {
        HOME: { participants: unknown[]; formation: { published: boolean } | null };
        AWAY: { participants: unknown[]; formation: { published: boolean } | null };
      };
    };
    assert.deepEqual(view.editable, { HOME: false, AWAY: true });
    const photos = view.sides.AWAY.participants as Array<{
      user: { id: string; presentation: { photoUrl: string | null } | null };
    }>;
    assert.equal(
      photos.find(({ user }) => user.id === pictured.userId)?.user.presentation?.photoUrl,
      "/media/pictured.jpg",
      "the lineup shows each player's profile photo",
    );
    for (const side of [view.sides.HOME, view.sides.AWAY]) {
      assert.equal(side.participants.length, 5);
      assert.equal(side.formation?.published, true);
    }
    await assert.rejects(
      () => service.matchTactics(stranger.id, game.id),
      (error: { statusCode?: number }) => error.statusCode === 404,
      "outsiders cannot read the match tactics",
    );

    const homeSide = (await service.matchTactics(homeCoach.id, game.id)) as {
      sides: { HOME: { participants: Array<{ id: string }> } };
    };
    const ids = homeSide.sides.HOME.participants.map((participant) => participant.id);
    const draft = (published: boolean, starters = ids): TeamGameFormationInput => ({
      name: "Match plan",
      formation: "2-2",
      matchFormat: "FIVE_V_FIVE",
      published,
      slots: starters.map((participantId, index) => ({
        participantId,
        position: index === 0 ? "GK" : "ANY",
        x: 50,
        y: 10 + index * 15,
        isStarter: true,
        sortOrder: index,
      })),
      bench: [],
    });

    await assert.rejects(
      () => service.saveSideFormation(awayCoach.id, game.id, "HOME", draft(false)),
      (error: { statusCode?: number }) => error.statusCode === 404 || error.statusCode === 403,
      "an opponent cannot edit the other side",
    );
    const awayIds = (
      (await service.matchTactics(awayCoach.id, game.id)) as {
        sides: { AWAY: { participants: Array<{ id: string }> } };
      }
    ).sides.AWAY.participants.map((participant) => participant.id);
    await assert.rejects(
      () => service.saveSideFormation(awayCoach.id, game.id, "AWAY", draft(false, ids)),
      (error: { code?: string }) => error.code === "TEAM_GAME_FORMATION_PARTICIPANT_NOT_ON_SIDE",
      "a side cannot use the other side's players",
    );

    // Editing the published snapshot creates a new current draft and keeps the published history.
    await service.saveSideFormation(homeCoach.id, game.id, "HOME", {
      ...draft(false),
      name: "Home tweak",
    });
    const after = (await service.matchTactics(awayCoach.id, game.id)) as {
      sides: {
        HOME: { formation: { name: string; published: boolean } };
        AWAY: { formation: { name: string } };
      };
    };
    assert.equal(after.sides.HOME.formation.name, "Home tweak");
    assert.equal(after.sides.HOME.formation.published, false);
    assert.notEqual(after.sides.AWAY.formation.name, "Home tweak");
    assert.equal(await db.teamGameFormation.count({ where: { gameId: game.id, side: "HOME" } }), 2);
    assert.equal(awayIds.length, 5);
    // The Team-wide lineup is never touched by a game edit.
    assert.equal(await db.teamLineup.count({ where: { teamId: home.id, name: "Home tweak" } }), 0);

    // Either side's lineup manager sets the match size; both lineups then need the new one.
    await assert.rejects(
      () => service.changeFormat(stranger.id, game.id, "SIX_V_SIX"),
      (error: { statusCode?: number }) => error.statusCode === 404,
    );
    await service.changeFormat(awayCoach.id, game.id, "SIX_V_SIX");
    assert.equal(
      (await db.teamGame.findUniqueOrThrow({ where: { id: game.id } })).format,
      "SIX_V_SIX",
    );
    await assert.rejects(
      () => service.saveSideFormation(homeCoach.id, game.id, "HOME", draft(false)),
      (error: { code?: string }) => error.code === "TEAM_GAME_FORMATION_FORMAT_MISMATCH",
      "a page still on the old size cannot bring it back",
    );
    await db.teamGameOfficiatingAgreement.create({
      data: {
        gameId: game.id,
        refereeUserId: homeCoach.id,
        reviewerUserId: awayCoach.id,
        frozenRoster: [{ userId: "x", side: "HOME", role: "STARTER" }],
      },
    });
    await assert.rejects(
      () => service.changeFormat(awayCoach.id, game.id, "FIVE_V_FIVE"),
      (error: { code?: string }) => error.code === "TEAM_GAME_STARTED",
      "the size is fixed once the referee has started the match",
    );
  } finally {
    await db.teamGameOfficiatingAgreement.deleteMany({ where: { game: { homeTeamId: home.id } } });
    await db.teamGame.deleteMany({ where: { homeTeamId: home.id } });
    await db.teamChallenge.deleteMany({ where: { id: challenge.id } });
    await db.team.deleteMany({ where: { id: { in: [home.id, away.id] } } });
    await db.user.deleteMany({ where: { id: { in: [homeCoach.id, awayCoach.id] } } });
  }
});
