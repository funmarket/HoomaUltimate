import assert from "node:assert/strict";
import test from "node:test";
import type { TeamLineupInput } from "@hooma/contracts";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Teams integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

async function resetDatabase() {
  await db.teamGame.deleteMany();
  await db.teamChallengeMessage.deleteMany();
  await db.teamChallenge.deleteMany();
  await db.teamLineupSlot.deleteMany();
  await db.teamLineup.deleteMany();
  await db.teamCapabilityGrant.deleteMany();
  await db.teamResponsibilityAssignment.deleteMany();
  await db.teamPlayer.deleteMany();
  await db.team.deleteMany();
  await db.communityMembership.deleteMany();
  await db.community.deleteMany();
  await db.webSession.deleteMany();
  await db.webCredential.deleteMany();
  await db.telegramIdentity.deleteMany();
  await db.platformRoleAssignment.deleteMany();
  await db.auditLog.deleteMany();
  await db.userPresentation.deleteMany();
  await db.userSanction.deleteMany();
  await db.user.deleteMany();
}

async function register(base: string, username: string) {
  const response = await fetch(`${base}/api/public/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
    body: JSON.stringify({
      loginUsername: username,
      password: "correct horse battery staple",
      displayUsername: username,
      displayName: username,
    }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  const credential = await db.webCredential.findUniqueOrThrow({
    where: { loginUsername: username },
  });
  return { cookie, userId: credential.userId };
}

function memberHeaders(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

function fiveAsideLineup(
  playerIds: readonly (string | null)[],
  published: boolean,
  name = "Matchday Five",
): TeamLineupInput {
  const positions: TeamLineupInput["slots"][number]["position"][] = ["GK", "CB", "CB", "CM", "ST"];
  const coordinates = [
    [50, 90],
    [30, 65],
    [70, 65],
    [50, 42],
    [50, 18],
  ] as const;

  return {
    name,
    formation: "1-2-1",
    matchFormat: "FIVE_V_FIVE",
    published,
    slots: positions.map((position, index) => ({
      teamPlayerId: playerIds[index] ?? null,
      position,
      x: coordinates[index]?.[0] ?? 50,
      y: coordinates[index]?.[1] ?? 50,
      isStarter: true,
      sortOrder: index,
    })),
  };
}

test("Team lifecycle includes resumable lineup drafts, publish privacy, and scoped authority", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const founder = await register(base, "founder_team");
    const communityCoach = await register(base, "community_coach");
    const assistant = await register(base, "assistant_team");
    const playerThree = await register(base, "lineup_three");
    const playerFour = await register(base, "lineup_four");
    const playerFive = await register(base, "lineup_five");

    const communityOneResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({ name: "Bab Souika" }),
    });
    assert.equal(communityOneResponse.status, 201);
    const communityOne = (await communityOneResponse.json()) as { id: string };

    const joinCommunityOne = await fetch(`${base}/api/v1/communities/${communityOne.id}/join`, {
      method: "POST",
      headers: memberHeaders(communityCoach.cookie),
    });
    assert.equal(joinCommunityOne.status, 201);

    const appointCommunityCoach = await fetch(
      `${base}/api/v1/communities/${communityOne.id}/coaches`,
      {
        method: "POST",
        headers: memberHeaders(founder.cookie),
        body: JSON.stringify({ userId: communityCoach.userId }),
      },
    );
    assert.equal(appointCommunityCoach.status, 201);

    const teamOneResponse = await fetch(`${base}/api/v1/teams`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({ communityId: communityOne.id, name: "Bab Souika FC" }),
    });
    assert.equal(teamOneResponse.status, 201);
    const teamOne = (await teamOneResponse.json()) as { id: string };

    const fallbackEdit = await fetch(`${base}/api/v1/teams/${teamOne.id}`, {
      method: "PATCH",
      headers: memberHeaders(communityCoach.cookie),
      body: JSON.stringify({ motto: "Houma first" }),
    });
    assert.equal(fallbackEdit.status, 200);

    const communityTwoResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(communityCoach.cookie),
      body: JSON.stringify({ name: "Medina" }),
    });
    assert.equal(communityTwoResponse.status, 201);
    const communityTwo = (await communityTwoResponse.json()) as { id: string };

    const teamTwoResponse = await fetch(`${base}/api/v1/teams`, {
      method: "POST",
      headers: memberHeaders(communityCoach.cookie),
      body: JSON.stringify({ communityId: communityTwo.id, name: "Medina FC" }),
    });
    assert.equal(teamTwoResponse.status, 201);
    const teamTwo = (await teamTwoResponse.json()) as { id: string };

    const publicTeams = await fetch(`${base}/api/public/v1/teams?limit=1`);
    assert.equal(publicTeams.status, 200);
    const page = (await publicTeams.json()) as { items: unknown[]; nextCursor: string | null };
    assert.equal(page.items.length, 1);
    assert.ok(page.nextCursor);

    const assignAssistant = await fetch(`${base}/api/v1/teams/${teamTwo.id}/assistants`, {
      method: "POST",
      headers: memberHeaders(communityCoach.cookie),
      body: JSON.stringify({
        userId: assistant.userId,
        capabilities: ["RESPOND_TO_CHALLENGE", "MANAGE_LINEUP"],
      }),
    });
    assert.equal(assignAssistant.status, 201);

    const deniedAssistantEdit = await fetch(`${base}/api/v1/teams/${teamTwo.id}`, {
      method: "PATCH",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify({ motto: "should fail" }),
    });
    assert.equal(deniedAssistantEdit.status, 403);

    for (const player of [playerThree, playerFour, playerFive]) {
      const addPlayer = await fetch(`${base}/api/v1/teams/${teamTwo.id}/players`, {
        method: "POST",
        headers: memberHeaders(communityCoach.cookie),
        body: JSON.stringify({ userId: player.userId }),
      });
      assert.equal(addPlayer.status, 201);
    }

    const teamTwoRoster = await db.teamPlayer.findMany({
      where: { teamId: teamTwo.id, leftAt: null, active: true },
      select: { id: true, userId: true },
    });
    assert.equal(teamTwoRoster.length, 5);
    const playerIdByUser = new Map(teamTwoRoster.map((player) => [player.userId, player.id]));
    const starterIds = [
      playerIdByUser.get(communityCoach.userId),
      playerIdByUser.get(assistant.userId),
      playerIdByUser.get(playerThree.userId),
      playerIdByUser.get(playerFour.userId),
      playerIdByUser.get(playerFive.userId),
    ];
    assert.ok(starterIds.every((id): id is string => Boolean(id)));

    const incompleteDraft = fiveAsideLineup([...starterIds.slice(0, 4), null], false);
    const saveDraft = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      method: "PUT",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify(incompleteDraft),
    });
    assert.equal(saveDraft.status, 200);
    const firstDraft = (await saveDraft.json()) as { id: string; published: boolean };
    assert.equal(firstDraft.published, false);

    const currentDraftResponse = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      headers: memberHeaders(assistant.cookie),
    });
    assert.equal(currentDraftResponse.status, 200);
    const currentDraft = (await currentDraftResponse.json()) as { id: string; published: boolean };
    assert.equal(currentDraft.id, firstDraft.id);
    assert.equal(currentDraft.published, false);

    const ordinaryPlayerPrivateRead = await fetch(
      `${base}/api/v1/teams/${teamTwo.id}/lineups/current`,
      {
        headers: memberHeaders(playerThree.cookie),
      },
    );
    assert.equal(ordinaryPlayerPrivateRead.status, 403);

    const publicBeforePublish = await fetch(`${base}/api/public/v1/teams/${teamTwo.id}`);
    assert.equal(publicBeforePublish.status, 200);
    const publicDraftView = (await publicBeforePublish.json()) as {
      lineups: Array<{ id: string }>;
    };
    assert.equal(publicDraftView.lineups.length, 0);

    const incompletePublish = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      method: "PUT",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify({ ...incompleteDraft, published: true }),
    });
    assert.equal(incompletePublish.status, 400);

    const publishResponse = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      method: "PUT",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify(fiveAsideLineup(starterIds, true)),
    });
    assert.equal(publishResponse.status, 200);
    const firstPublished = (await publishResponse.json()) as { id: string; published: boolean };
    assert.equal(firstPublished.id, firstDraft.id);
    assert.equal(firstPublished.published, true);

    const publicAfterPublish = await fetch(`${base}/api/public/v1/teams/${teamTwo.id}`);
    assert.equal(publicAfterPublish.status, 200);
    const publicPublishedView = (await publicAfterPublish.json()) as {
      lineups: Array<{ id: string }>;
    };
    assert.equal(publicPublishedView.lineups[0]?.id, firstDraft.id);

    const secondDraftResponse = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      method: "PUT",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify(fiveAsideLineup([...starterIds.slice(0, 4), null], false, "Next Match")),
    });
    assert.equal(secondDraftResponse.status, 200);
    const secondDraft = (await secondDraftResponse.json()) as { id: string; published: boolean };
    assert.notEqual(secondDraft.id, firstPublished.id);
    assert.equal(secondDraft.published, false);

    const publicWhileEditing = await fetch(`${base}/api/public/v1/teams/${teamTwo.id}`);
    assert.equal(publicWhileEditing.status, 200);
    const publicWhileEditingView = (await publicWhileEditing.json()) as {
      lineups: Array<{ id: string }>;
    };
    assert.equal(publicWhileEditingView.lineups[0]?.id, firstPublished.id);

    const resaveDraftResponse = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      method: "PUT",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify(
        fiveAsideLineup([...starterIds.slice(0, 4), null], false, "Next Match Revised"),
      ),
    });
    assert.equal(resaveDraftResponse.status, 200);
    const resavedDraft = (await resaveDraftResponse.json()) as { id: string; name: string };
    assert.equal(resavedDraft.id, secondDraft.id);
    assert.equal(resavedDraft.name, "Next Match Revised");

    const publishSecondResponse = await fetch(
      `${base}/api/v1/teams/${teamTwo.id}/lineups/current`,
      {
        method: "PUT",
        headers: memberHeaders(assistant.cookie),
        body: JSON.stringify(fiveAsideLineup(starterIds, true, "Next Match Revised")),
      },
    );
    assert.equal(publishSecondResponse.status, 200);
    const secondPublished = (await publishSecondResponse.json()) as { id: string };
    assert.equal(secondPublished.id, secondDraft.id);

    const currentRows = await db.teamLineup.count({
      where: { teamId: teamTwo.id, active: true, isCurrent: true },
    });
    assert.equal(currentRows, 1);

    const publicAfterSecondPublish = await fetch(`${base}/api/public/v1/teams/${teamTwo.id}`);
    const latestPublic = (await publicAfterSecondPublish.json()) as {
      lineups: Array<{ id: string }>;
    };
    assert.equal(latestPublic.lineups[0]?.id, secondPublished.id);

    const duplicateIds = [...starterIds];
    duplicateIds[1] = duplicateIds[0];
    const duplicateAssignment = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      method: "PUT",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify(fiveAsideLineup(duplicateIds, true)),
    });
    assert.equal(duplicateAssignment.status, 400);

    const teamOnePlayer = await db.teamPlayer.findUniqueOrThrow({
      where: { teamId_userId: { teamId: teamOne.id, userId: founder.userId } },
      select: { id: true },
    });
    const foreignIds = [...starterIds];
    foreignIds[0] = teamOnePlayer.id;
    const foreignAssignment = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      method: "PUT",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify(fiveAsideLineup(foreignIds, true)),
    });
    assert.equal(foreignAssignment.status, 400);

    const formatMismatch = await fetch(`${base}/api/v1/teams/${teamTwo.id}/lineups/current`, {
      method: "PUT",
      headers: memberHeaders(assistant.cookie),
      body: JSON.stringify({ ...fiveAsideLineup(starterIds, false), formation: "4-3-3" }),
    });
    assert.equal(formatMismatch.status, 400);

    const selfChallenge = await fetch(`${base}/api/v1/teams/challenges`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({
        challengerTeamId: teamOne.id,
        challengedTeamId: teamOne.id,
        format: "FIVE_V_FIVE",
      }),
    });
    assert.equal(selfChallenge.status, 400);

    const unreadyChallenge = await fetch(`${base}/api/v1/teams/challenges`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({
        challengerTeamId: teamOne.id,
        challengedTeamId: teamTwo.id,
        format: "FIVE_V_FIVE",
        message: "Friday?",
      }),
    });
    assert.equal(
      unreadyChallenge.status,
      409,
      "an unready challenger Team cannot create a Challenge",
    );
    await makeTeamMatchReady(db, teamOne.id, founder.userId);

    const challengeResponse = await fetch(`${base}/api/v1/teams/challenges`, {
      method: "POST",
      headers: memberHeaders(founder.cookie),
      body: JSON.stringify({
        challengerTeamId: teamOne.id,
        challengedTeamId: teamTwo.id,
        format: "FIVE_V_FIVE",
        message: "Friday?",
      }),
    });
    assert.equal(challengeResponse.status, 201);
    const challenge = (await challengeResponse.json()) as { id: string };

    const prematureMessage = await fetch(
      `${base}/api/v1/teams/challenges/${challenge.id}/messages`,
      {
        method: "POST",
        headers: memberHeaders(assistant.cookie),
        body: JSON.stringify({ body: "Too early." }),
      },
    );
    assert.equal(prematureMessage.status, 409);

    const acceptResponse = await fetch(`${base}/api/v1/teams/challenges/${challenge.id}/accept`, {
      method: "POST",
      headers: memberHeaders(assistant.cookie),
    });
    assert.equal(acceptResponse.status, 200);

    const messageResponse = await fetch(
      `${base}/api/v1/teams/challenges/${challenge.id}/messages`,
      {
        method: "POST",
        headers: memberHeaders(assistant.cookie),
        body: JSON.stringify({ body: "We are in." }),
      },
    );
    assert.equal(messageResponse.status, 201);

    const games = await fetch(`${base}/api/v1/teams/games`, {
      headers: { cookie: assistant.cookie },
    });
    assert.equal(games.status, 200);
    const gameRows = (await games.json()) as unknown[];
    assert.equal(gameRows.length, 1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await resetDatabase();
  }
});

test("independent Teams are public, directly managed, and optionally linked under Community authorization", async () => {
  await resetDatabase();
  const app = createApp(config, createContainer(config));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = Date.now().toString(36);

  try {
    const creator = await register(base, `ind_creator_${suffix}`);
    const teammate = await register(base, `ind_player_${suffix}`);
    const coach = await register(base, `ind_coach_${suffix}`);
    const member = await register(base, `ind_member_${suffix}`);

    const createIndependent = async (name: string, communityId?: string | null) => {
      const response = await fetch(`${base}/api/v1/teams`, {
        method: "POST",
        headers: memberHeaders(creator.cookie),
        body: JSON.stringify({ name, ...(communityId !== undefined ? { communityId } : {}) }),
      });
      assert.equal(response.status, 201);
      return (await response.json()) as { id: string };
    };

    const independent = await createIndependent(`Independent Null ${suffix}`, null);
    const omitted = await createIndependent(`Independent Omitted ${suffix}`);
    for (const team of [independent, omitted]) {
      const row = await db.team.findUniqueOrThrow({ where: { id: team.id } });
      assert.equal(row.communityId, null);
      assert.equal(row.status, "ACTIVE");
      assert.equal(
        await db.teamPlayer.count({
          where: { teamId: team.id, userId: creator.userId, active: true, leftAt: null },
        }),
        1,
      );
      assert.equal(
        await db.teamResponsibilityAssignment.count({
          where: {
            teamId: team.id,
            userId: creator.userId,
            role: "COACH",
            revokedAt: null,
          },
        }),
        1,
      );
      assert.equal((await fetch(`${base}/api/public/v1/teams/${team.id}`)).status, 200);
    }

    const publicListResponse = await fetch(
      `${base}/api/public/v1/teams?search=${encodeURIComponent(`Independent Null ${suffix}`)}`,
    );
    assert.equal(publicListResponse.status, 200);
    const publicList = (await publicListResponse.json()) as { items: Array<{ id: string }> };
    assert.ok(publicList.items.some((team) => team.id === independent.id));

    const managedResponse = await fetch(`${base}/api/v1/teams/managed`, {
      headers: memberHeaders(creator.cookie),
    });
    assert.equal(managedResponse.status, 200);
    const managed = (await managedResponse.json()) as Array<{ id: string }>;
    assert.ok(managed.some((team) => team.id === independent.id));

    const edited = await fetch(`${base}/api/v1/teams/${independent.id}`, {
      method: "PATCH",
      headers: memberHeaders(creator.cookie),
      body: JSON.stringify({ motto: "Managed by direct Team Coach" }),
    });
    assert.equal(edited.status, 200);
    const addPlayer = await fetch(`${base}/api/v1/teams/${independent.id}/players`, {
      method: "POST",
      headers: memberHeaders(creator.cookie),
      body: JSON.stringify({ userId: teammate.userId }),
    });
    assert.equal(addPlayer.status, 201);
    assert.equal(
      await db.teamPlayer.count({
        where: { teamId: independent.id, userId: teammate.userId, active: true, leftAt: null },
      }),
      1,
    );

    const communityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(creator.cookie),
      body: JSON.stringify({ name: `Optional Association ${suffix}` }),
    });
    assert.equal(communityResponse.status, 201);
    const community = (await communityResponse.json()) as { id: string };

    const coachCommunityResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(creator.cookie),
      body: JSON.stringify({ name: `Coach Association ${suffix}` }),
    });
    assert.equal(coachCommunityResponse.status, 201);
    const coachCommunity = (await coachCommunityResponse.json()) as { id: string };

    for (const person of [coach, member]) {
      const join = await fetch(`${base}/api/v1/communities/${community.id}/join`, {
        method: "POST",
        headers: memberHeaders(person.cookie),
      });
      assert.equal(join.status, 201);
    }
    const coachJoin = await fetch(`${base}/api/v1/communities/${coachCommunity.id}/join`, {
      method: "POST",
      headers: memberHeaders(coach.cookie),
    });
    assert.equal(coachJoin.status, 201);
    const appointCoach = await fetch(`${base}/api/v1/communities/${coachCommunity.id}/coaches`, {
      method: "POST",
      headers: memberHeaders(creator.cookie),
      body: JSON.stringify({ userId: coach.userId }),
    });
    assert.equal(appointCoach.status, 201);

    const createLinked = async (cookie: string, name: string, communityId = community.id) =>
      fetch(`${base}/api/v1/teams`, {
        method: "POST",
        headers: memberHeaders(cookie),
        body: JSON.stringify({ communityId, name }),
      });
    const founderLinked = await createLinked(creator.cookie, `Founder Linked ${suffix}`);
    assert.equal(founderLinked.status, 201);
    const coachLinked = await createLinked(
      coach.cookie,
      `Coach Linked ${suffix}`,
      coachCommunity.id,
    );
    assert.equal(coachLinked.status, 201);

    const memberLinked = await createLinked(member.cookie, `Member Linked ${suffix}`);
    assert.equal(memberLinked.status, 403);
    const forged = await fetch(`${base}/api/v1/teams`, {
      method: "POST",
      headers: memberHeaders(creator.cookie),
      body: JSON.stringify({ communityId: `forged-${suffix}`, name: `Forged ${suffix}` }),
    });
    assert.notEqual(forged.status, 201);

    await assert.rejects(
      db.team.create({
        data: {
          communityId: community.id,
          name: `Duplicate Linked ${suffix}`,
          slug: `duplicate-linked-${suffix}`,
          createdByUserId: creator.userId,
        },
      }),
      { code: "P2002" },
    );
    assert.equal(
      await db.team.count({ where: { communityId: community.id, status: "ACTIVE" } }),
      1,
    );

    const communityCounts = await db.community.findUniqueOrThrow({
      where: { id: community.id },
      select: { _count: { select: { teams: true } } },
    });
    assert.equal(communityCounts._count.teams, 1);

    const independentOnlyCommunity = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: memberHeaders(teammate.cookie),
      body: JSON.stringify({ name: `Independent Only ${suffix}` }),
    });
    assert.equal(independentOnlyCommunity.status, 201);
    const independentCommunity = (await independentOnlyCommunity.json()) as { id: string };
    const independentCommunityCount = await db.community.findUniqueOrThrow({
      where: { id: independentCommunity.id },
      select: { _count: { select: { teams: true } } },
    });
    assert.equal(independentCommunityCount._count.teams, 0);
    const unrelatedArchive = await fetch(`${base}/api/v1/communities/${independentCommunity.id}`, {
      method: "DELETE",
      headers: memberHeaders(teammate.cookie),
    });
    assert.equal(unrelatedArchive.status, 200);
    assert.equal(
      (await db.team.findUniqueOrThrow({ where: { id: independent.id } })).communityId,
      null,
    );
  } finally {
    server.close();
    await new Promise<void>((resolve) => server.once("close", resolve));
  }
});

test("spectators see only eligible games and a minimal read-only projection", async () => {
  await resetDatabase();
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const route = `${base}/api/v1/teams/games`;
  try {
    const coach = await register(base, "spectator_owner");
    const outsider = await register(base, "spectator_unrelated");
    const headers = memberHeaders(outsider.cookie);
    const community = await db.community.create({
      data: {
        name: "Private",
        slug: "spectator-private-group",
        visibility: "PRIVATE",
        createdByUserId: coach.userId,
      },
    });
    const makeTeam = (slug: string, communityId: string | null = null) =>
      db.team.create({ data: { slug, name: slug, communityId, createdByUserId: coach.userId } });
    const home = await makeTeam("spectator-home");
    const away = await makeTeam("spectator-away");
    const privateTeam = await makeTeam("spectator-private", community.id);
    await db.teamResponsibilityAssignment.create({
      data: { teamId: home.id, userId: coach.userId, role: "COACH" },
    });
    async function makeGame(awayTeamId: string, completed = false) {
      const challenge = await db.teamChallenge.create({
        data: {
          challengerTeamId: home.id,
          challengedTeamId: awayTeamId,
          createdByUserId: coach.userId,
          format: "FIVE_V_FIVE",
          status: "ACCEPTED",
          message: "PRIVATE_CHALLENGE_MESSAGE",
        },
      });
      return db.teamGame.create({
        data: {
          challengeId: challenge.id,
          homeTeamId: home.id,
          awayTeamId,
          format: "FIVE_V_FIVE",
          status: completed ? "COMPLETED" : "SCHEDULING",
          venueName: "PRIVATE_VENUE",
          address: "PRIVATE_ADDRESS",
          createdAt: new Date("2026-01-01T12:00:00.000Z"),
        },
      });
    }
    const played = await makeGame(away.id, true);
    const hidden = await makeGame(privateTeam.id);
    const internal = await db.teamGame.create({
      data: { kind: "INTERNAL", homeTeamId: home.id, awayTeamId: home.id, format: "FIVE_V_FIVE" },
    });
    await db.teamGameOfficialResult.createMany({
      data: [
        {
          gameId: played.id,
          revision: 1,
          reportRef: "spectator-result-v1",
          homeScore: 1,
          awayScore: 0,
          recordedByUserId: coach.userId,
        },
        {
          gameId: played.id,
          revision: 2,
          reportRef: "spectator-result-v2",
          homeScore: 2,
          awayScore: 1,
          recordedByUserId: coach.userId,
        },
      ],
    });
    const rest = [];
    for (let i = 0; i < 30; i++) rest.push(await makeGame(away.id));

    assert.equal((await fetch(`${route}/discover`)).status, 401);
    assert.equal((await fetch(`${route}/discover/${played.id}`)).status, 401);
    const first = await fetch(`${route}/discover`, { headers });
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("cache-control"), "private, no-store");
    const page = await first.json();
    assert.equal(page.games.length, 30);
    assert.ok(page.nextCursor);
    const next = await fetch(`${route}/discover?cursor=${encodeURIComponent(page.nextCursor)}`, {
      headers,
    });
    assert.equal(next.status, 200);
    const finalPage = await next.json();
    assert.deepEqual(
      [...page.games, ...finalPage.games].map((game: { id: string }) => game.id).sort(),
      [played.id, ...rest.map((game) => game.id)].sort(),
    );
    assert.equal(finalPage.nextCursor, null);
    assert.equal((await fetch(`${route}/discover?cursor=invalid`, { headers })).status, 400);
    for (const id of [hidden.id, internal.id])
      assert.equal((await fetch(`${route}/discover/${id}`, { headers })).status, 404);
    assert.equal((await fetch(`${route}/${played.id}`, { headers })).status, 404);
    assert.equal(
      (await fetch(`${route}/${played.id}`, { headers: memberHeaders(coach.cookie) })).status,
      200,
    );
    const detail = await fetch(`${route}/discover/${played.id}`, { headers });
    assert.equal(detail.status, 200);
    const summary = await detail.json();
    assert.deepEqual(Object.keys(summary).sort(), [
      "awayTeam",
      "format",
      "homeTeam",
      "id",
      "officialScore",
      "place",
      "scheduledAt",
      "status",
    ]);
    assert.deepEqual(summary.officialScore, { homeScore: 2, awayScore: 1 });
    assert.equal(summary.place, null);
    assert.doesNotMatch(
      JSON.stringify([summary, page, finalPage]),
      /PRIVATE_|recordedByUserId|reportRef|badgeMediaId/,
    );
    await db.team.update({ where: { id: away.id }, data: { status: "ARCHIVED" } });
    assert.equal((await fetch(`${route}/discover/${played.id}`, { headers })).status, 404);
    assert.deepEqual(await (await fetch(`${route}/discover`, { headers })).json(), {
      games: [],
      nextCursor: null,
    });
  } finally {
    await db.teamGameOfficialResult.deleteMany({
      where: { reportRef: { in: ["spectator-result-v1", "spectator-result-v2"] } },
    });
    await resetDatabase();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
