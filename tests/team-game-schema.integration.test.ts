import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";

const db = getDatabaseClient();

async function fixture() {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const user = await db.user.create({ data: {} });
  const other = await db.user.create({ data: {} });
  const team = await db.team.create({
    data: { slug: `tg-schema-a-${suffix}`, name: "Schema A", createdByUserId: user.id },
  });
  const rival = await db.team.create({
    data: { slug: `tg-schema-b-${suffix}`, name: "Schema B", createdByUserId: user.id },
  });
  const cleanup = async () => {
    await db.teamGame.deleteMany({ where: { homeTeamId: { in: [team.id, rival.id] } } });
    await db.team.deleteMany({ where: { id: { in: [team.id, rival.id] } } });
    await db.user.deleteMany({ where: { id: { in: [user.id, other.id] } } });
  };
  return { user, other, team, rival, cleanup };
}

test("TeamGame kind shape is enforced: CHALLENGE needs a Challenge and two Teams, INTERNAL needs one Team and no Challenge", async () => {
  const f = await fixture();
  try {
    await assert.rejects(
      () =>
        db.teamGame.create({
          data: {
            kind: "INTERNAL",
            format: "FIVE_V_FIVE",
            homeTeamId: f.team.id,
            awayTeamId: f.rival.id,
          },
        }),
      /TeamGame_kind_shape_check/,
    );
    await assert.rejects(
      () =>
        db.teamGame.create({
          data: {
            kind: "CHALLENGE",
            format: "FIVE_V_FIVE",
            homeTeamId: f.team.id,
            awayTeamId: f.team.id,
          },
        }),
      /TeamGame_kind_shape_check/,
    );
    const internal = await db.teamGame.create({
      data: {
        kind: "INTERNAL",
        format: "SEVEN_V_SEVEN",
        homeTeamId: f.team.id,
        awayTeamId: f.team.id,
      },
    });
    assert.equal(internal.challengeId, null);
  } finally {
    await f.cleanup();
  }
});

test("game squads and formations are unique per game, ordered, and deleted with their game only", async () => {
  const f = await fixture();
  try {
    const game = await db.teamGame.create({
      data: {
        kind: "INTERNAL",
        format: "FIVE_V_FIVE",
        homeTeamId: f.team.id,
        awayTeamId: f.team.id,
      },
    });
    const home = await db.teamGameParticipant.create({
      data: {
        gameId: game.id,
        teamId: f.team.id,
        side: "HOME",
        userId: f.user.id,
        source: "TEAM_PLAYER",
        selectedByUserId: f.user.id,
      },
    });
    await assert.rejects(
      () =>
        db.teamGameParticipant.create({
          data: {
            gameId: game.id,
            teamId: f.team.id,
            side: "AWAY",
            userId: f.user.id,
            source: "TEAM_PLAYER",
            selectedByUserId: f.user.id,
          },
        }),
      /Unique constraint/,
      "a User cannot be on both sides of one game",
    );
    const formationData = {
      gameId: game.id,
      teamId: f.team.id,
      side: "HOME" as const,
      createdByUserId: f.user.id,
      name: "Draft",
      formation: "2-2",
      matchFormat: "FIVE_V_FIVE" as const,
      isCurrent: true,
    };
    const formation = await db.teamGameFormation.create({
      data: {
        ...formationData,
        slots: { create: [{ participantId: home.id, position: "GK", sortOrder: 0 }] },
        bench: { create: [{ participantId: home.id, sortOrder: 0 }] },
      },
    });
    await assert.rejects(
      () => db.teamGameFormation.create({ data: formationData }),
      /Unique constraint|one_current_per_side/,
      "only one current formation per game side",
    );
    await db.teamGameFormation.create({
      data: { ...formationData, side: "AWAY", isCurrent: true },
    });
    await db.teamGameFormation.update({ where: { id: formation.id }, data: { isCurrent: false } });
    await db.teamGameFormation.create({ data: formationData });

    await db.teamGame.delete({ where: { id: game.id } });
    assert.equal(await db.teamGameParticipant.count({ where: { gameId: game.id } }), 0);
    assert.equal(await db.teamGameFormation.count({ where: { gameId: game.id } }), 0);
    assert.equal(
      await db.teamGameFormationBench.count({ where: { formationId: formation.id } }),
      0,
    );
    assert.ok(
      await db.team.findUnique({ where: { id: f.team.id } }),
      "Team survives game deletion",
    );
  } finally {
    await f.cleanup();
  }
});
