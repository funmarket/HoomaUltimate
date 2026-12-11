import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { PrismaTeamRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team.repository.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();

const FORBIDDEN = [
  "badgeObjectKey",
  "bannerObjectKey",
  "badgeMediaId",
  "bannerMediaId",
  "badgeContentType",
  "bannerContentType",
  "badgeSizeBytes",
  "bannerSizeBytes",
  "hidden-key",
];

test("Challenge and Game reads never expose Team media keys or persistence fields", async () => {
  const suffix = Date.now().toString(36);
  const user = await db.user.create({ data: {} });
  const makeTeam = (label: string) =>
    db.team.create({
      data: {
        slug: `proj-${label}-${suffix}`,
        name: `Projection ${label}`,
        createdByUserId: user.id,
        badgeObjectKey: "hidden-key-badge",
        badgeMediaId: `hidden-key-badge-media-${label}-${suffix}`,
        badgeContentType: "image/webp",
        badgeSizeBytes: 10,
        bannerObjectKey: "hidden-key-banner",
        bannerMediaId: `hidden-key-banner-media-${label}-${suffix}`,
        bannerContentType: "image/webp",
        bannerSizeBytes: 10,
      },
    });
  const home = await makeTeam("home");
  const away = await makeTeam("away");
  await db.teamResponsibilityAssignment.create({
    data: { teamId: home.id, userId: user.id, role: "COACH" },
  });
  await makeTeamMatchReady(db, home.id, user.id);
  await makeTeamMatchReady(db, away.id, user.id);
  const teams = new PrismaTeamRepository(db);
  try {
    const challenge = await teams.createChallenge(user.id, {
      challengerTeamId: home.id,
      challengedTeamId: away.id,
      format: "FIVE_V_FIVE",
      proposedAt: null,
      proposedEndsAt: null,
      placeId: null,
      venueName: "Field",
      address: null,
      message: null,
    });
    await new PrismaTeamChallengeAcceptanceRepository(db).accept(
      challenge.id,
      challenge.createdByUserId,
    );
    const game = await db.teamGame.findFirstOrThrow({ where: { challengeId: challenge.id } });
    const payloads = {
      created: challenge,
      detail: await teams.getChallengeForUser(challenge.id, user.id),
      outgoing: await teams.listOutgoing(user.id, 20),
      games: await teams.listGames(user.id, 20),
      game: await teams.getGame(game.id, user.id),
    };
    for (const [name, payload] of Object.entries(payloads)) {
      assert.ok(payload, `${name} should exist`);
      const json = JSON.stringify(payload);
      for (const key of FORBIDDEN)
        assert.ok(!json.includes(key), `${name} must not contain ${key}`);
      assert.ok(json.includes(home.name), `${name} still names the Teams`);
    }
    // Challenge and Game lists carry only the crest, as the public image route.
    for (const name of ["outgoing", "games"] as const) {
      const json = JSON.stringify(payloads[name]);
      assert.ok(
        json.includes(`/api/public/v1/teams/${home.id}/identity/badge/content`),
        `${name} resolves the crest route`,
      );
      assert.ok(!json.includes("identity/banner"), `${name} carries no banner`);
    }
  } finally {
    await db.teamGame.deleteMany({ where: { homeTeamId: home.id } });
    await db.teamChallenge.deleteMany({ where: { challengerTeamId: home.id } });
    await db.team.deleteMany({ where: { id: { in: [home.id, away.id] } } });
    await db.user.deleteMany({ where: { id: user.id } });
  }
});
