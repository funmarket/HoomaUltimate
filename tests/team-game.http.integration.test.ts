import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Team game HTTP tests");
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  MEDIA_STORAGE_SCOPE: "development",
});
const db = getDatabaseClient();
const HOUR = 3_600_000;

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
  assert.equal(response.status, 201, await response.clone().text());
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  const credential = await db.webCredential.findUniqueOrThrow({
    where: { loginUsername: username },
  });
  return { cookie, userId: credential.userId };
}

test("Team game HTTP routes: tactics, squad, check-in, scheduling and discipline obey Team authorization", async () => {
  const container = createContainer(config);
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = Date.now().toString(36);

  try {
    const homeCoach = await register(base, `tg_home_${suffix}`);
    const awayCoach = await register(base, `tg_away_${suffix}`);
    const outsider = await register(base, `tg_out_${suffix}`);
    const call = (who: { cookie: string } | null, method: string, path: string, body?: unknown) =>
      fetch(`${base}/api/v1/teams${path}`, {
        method,
        headers: {
          origin: config.WEB_ORIGIN,
          "content-type": "application/json",
          ...(who ? { cookie: who.cookie } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    // Route payloads are asserted field by field; a typed mirror would only duplicate the contracts.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = async (response: Response) => (await response.json()) as Record<string, any>;

    const makeTeam = async (label: string, coach: { userId: string }) => {
      const team = await db.team.create({
        data: { slug: `tg-${label}-${suffix}`, name: `TG ${label}`, createdByUserId: coach.userId },
      });
      await db.teamResponsibilityAssignment.create({
        data: { teamId: team.id, userId: coach.userId, role: "COACH" },
      });
      await makeTeamMatchReady(db, team.id, coach.userId);
      return team;
    };
    const home = await makeTeam("home", homeCoach);
    const away = await makeTeam("away", awayCoach);
    const challenge = await db.teamChallenge.create({
      data: {
        challengerTeamId: home.id,
        challengedTeamId: away.id,
        createdByUserId: homeCoach.userId,
        format: "FIVE_V_FIVE",
      },
    });
    await new PrismaTeamChallengeAcceptanceRepository(db).accept(
      challenge.id,
      challenge.createdByUserId,
    );
    const game = await db.teamGame.findFirstOrThrow({ where: { challengeId: challenge.id } });
    const gid = game.id;

    // Authentication and visibility.
    assert.equal((await call(null, "GET", `/games/${gid}/tactics`)).status, 401);
    assert.equal((await call(outsider, "GET", `/games/${gid}/tactics`)).status, 404);
    const tactics = await json(await call(homeCoach, "GET", `/games/${gid}/tactics`));
    assert.deepEqual(tactics.editable, { HOME: true, AWAY: false });
    assert.equal(tactics.sides.HOME.participants.length, 5);

    // Squad: add a reserve, a starter cannot be removed, the other side cannot be managed.
    const reserve = await db.user.create({ data: {} });
    await db.teamPlayer.create({ data: { teamId: home.id, userId: reserve.id } });
    assert.equal(
      (
        await call(awayCoach, "POST", `/games/${gid}/sides/HOME/participants`, {
          userId: reserve.id,
        })
      ).status,
      404,
    );
    const added = await call(homeCoach, "POST", `/games/${gid}/sides/HOME/participants`, {
      userId: reserve.id,
    });
    assert.equal(added.status, 200);
    assert.deepEqual(await added.json(), { added: true });
    const starterId = tactics.sides.HOME.participants[0].user.id as string;
    assert.equal(
      (await call(homeCoach, "DELETE", `/games/${gid}/sides/HOME/participants/${starterId}`))
        .status,
      409,
    );
    assert.equal(
      (await call(homeCoach, "DELETE", `/games/${gid}/sides/HOME/participants/${reserve.id}`))
        .status,
      200,
    );

    // Scheduling: the away Team confirms the home Team's proposal; the response carries the game kickoff.
    const startsAt = new Date(Date.now() + 2 * HOUR);
    const endsAt = new Date(Date.now() + 3 * HOUR);
    const proposed = await call(homeCoach, "POST", `/games/${gid}/schedule-proposals`, {
      side: "HOME",
      startsAt,
      endsAt,
      venueName: "Home ground",
    });
    assert.equal(proposed.status, 201);
    const proposal = await json(proposed);
    assert.equal(proposal.status, "PENDING");
    assert.equal(
      (await call(homeCoach, "POST", `/games/${gid}/schedule-proposals/${proposal.id}/accept`))
        .status,
      404,
    );
    const accepted = await call(
      awayCoach,
      "POST",
      `/games/${gid}/schedule-proposals/${proposal.id}/accept`,
    );
    assert.equal(accepted.status, 200);
    assert.equal((await json(accepted)).status, "ACCEPTED");
    const listed = await json(await call(awayCoach, "GET", `/games/${gid}/schedule-proposals`));
    assert.equal(listed.proposals.length, 1);
    assert.equal((await db.teamGame.findUniqueOrThrow({ where: { id: gid } })).status, "CONFIRMED");

    // Check-in: kickoff is inside the 60-minute window only after we move it; squad members only.
    const player = tactics.sides.HOME.participants[1].user.id as string;
    const playerLogin = `tg_player_${suffix}`;
    const playerSession = await register(base, playerLogin);
    await db.teamGameParticipant.updateMany({
      where: { gameId: gid, userId: player },
      data: { userId: playerSession.userId },
    });
    assert.equal((await call(playerSession, "POST", `/games/${gid}/check-in`, {})).status, 409);
    await db.teamGame.update({
      where: { id: gid },
      data: {
        scheduledAt: new Date(Date.now() + 30 * 60_000),
        endsAt: new Date(Date.now() + 2 * HOUR),
      },
    });
    assert.equal((await call(outsider, "POST", `/games/${gid}/check-in`, {})).status, 403);
    const checkedIn = await call(playerSession, "POST", `/games/${gid}/check-in`, {
      latitude: 47.9,
      longitude: 106.9,
    });
    assert.equal(checkedIn.status, 200);
    assert.equal((await json(checkedIn)).checkedIn, true);
    assert.equal((await call(playerSession, "POST", `/games/${gid}/check-in`, {})).status, 200);
    const attendance = await json(await call(awayCoach, "GET", `/games/${gid}/check-ins`));
    assert.deepEqual(attendance.checkedInUserIds, [playerSession.userId]);
    assert.equal(attendance.checkedIn, false, "checkedIn is the reader's own state");
    assert.equal(attendance.eligible, false, "a coach outside the squad is not eligible");
    assert.equal(
      (await json(await call(playerSession, "GET", `/games/${gid}/check-ins`))).checkedIn,
      true,
    );
    assert.equal((await call(outsider, "GET", `/games/${gid}/check-ins`)).status, 404);

    // Discipline: only the Coach cards; two Yellows make a Red; check-in still works for the suspended player.
    const target = playerSession.userId;
    await db.teamPlayer.upsert({
      where: { teamId_userId: { teamId: home.id, userId: target } },
      create: { teamId: home.id, userId: target },
      update: { active: true },
    });
    assert.equal(
      (
        await call(playerSession, "POST", `/${home.id}/players/${target}/yellow-cards`, {
          reason: "self",
        })
      ).status,
      403,
    );
    const y1 = await call(homeCoach, "POST", `/${home.id}/players/${target}/yellow-cards`, {
      reason: "late tackle",
    });
    assert.equal(y1.status, 201);
    assert.equal((await json(y1)).red, null);
    const y2 = await json(
      await call(homeCoach, "POST", `/${home.id}/players/${target}/yellow-cards`, {
        reason: "dissent",
      }),
    );
    assert.equal(y2.red.kind, "RED");
    const ledger = await json(await call(homeCoach, "GET", `/${home.id}/discipline`));
    assert.equal(ledger.cards.length, 3);
    const own = await json(await call(playerSession, "GET", `/${home.id}/discipline`));
    assert.ok(own.cards.every((card: { userId: string }) => card.userId === target));
    assert.equal((await call(playerSession, "POST", `/games/${gid}/check-in`, {})).status, 200);
    // Team games are visible to anyone who can view the Team, internal games included, without
    // any private match data; others get not-found.
    const internal = await db.teamGame.create({
      data: {
        kind: "INTERNAL",
        format: "FIVE_V_FIVE",
        homeTeamId: home.id,
        awayTeamId: home.id,
        status: "SCHEDULING",
      },
    });
    const teamGames = await json(await call(playerSession, "GET", `/${home.id}/games`));
    assert.deepEqual(
      teamGames.games.map((g: { id: string }) => g.id).sort(),
      [gid, internal.id].sort(),
    );
    assert.deepEqual(Object.keys(teamGames.games[0]).sort(), [
      "address",
      "awayTeam",
      "endsAt",
      "format",
      "homeTeam",
      "id",
      "kind",
      "place",
      "scheduledAt",
      "status",
      "venueName",
    ]);
    assert.equal((await call(outsider, "GET", `/${home.id}/games`)).status, 404);

    // Match Whistle: per-match authorization. Squad members and either side's manager post; outsiders see 404;
    // a Team Room suspension (the Red above) never blocks it.
    assert.equal((await call(outsider, "GET", `/games/${gid}/match-whistle`)).status, 404);
    assert.equal(
      (await call(outsider, "POST", `/games/${gid}/match-whistle/messages`, { body: "hi" })).status,
      404,
    );
    assert.equal(
      (await call(playerSession, "POST", `/games/${gid}/match-whistle/messages`, { body: "   " }))
        .status,
      400,
    );
    assert.equal(
      (
        await call(playerSession, "POST", `/games/${gid}/match-whistle/messages`, {
          body: "x".repeat(1201),
        })
      ).status,
      400,
    );
    const quotaBefore = await db.whistleQuota.findUnique({ where: { userId: target } });
    const posted = await call(playerSession, "POST", `/games/${gid}/match-whistle/messages`, {
      body: "On my way",
    });
    assert.equal(posted.status, 201);
    assert.equal(
      (
        await call(awayCoach, "POST", `/games/${gid}/match-whistle/messages`, {
          body: "See you there",
        })
      ).status,
      201,
    );
    const whistle = await json(await call(homeCoach, "GET", `/games/${gid}/match-whistle`));
    assert.deepEqual(
      whistle.messages.map((m: { body: string }) => m.body),
      ["On my way", "See you there"],
    );
    const postedMessage = await json(posted);
    const metadata = await db.whistleMetadata.findUniqueOrThrow({
      where: { id: postedMessage.id },
    });
    assert.equal(metadata.contextType, "TEAM_GAME");
    assert.equal(metadata.contextId, gid);
    assert.equal(metadata.expiresAt.toISOString(), whistle.closesAt);
    assert.equal(postedMessage.expiresAt, whistle.closesAt);
    assert.equal("body" in metadata, false);
    assert.equal(
      await container.redis.command(["GET", `whistle:body:${postedMessage.id}`]),
      "On my way",
    );
    assert.deepEqual(await db.whistleQuota.findUnique({ where: { userId: target } }), quotaBefore);
    assert.ok(whistle.closesAt > whistle.opensAt);
    const publicContext = await fetch(`${base}/api/v1/whistles/contexts/TEAM_GAME/${gid}`, {
      headers: { origin: config.WEB_ORIGIN, cookie: outsider.cookie },
    });
    assert.equal(publicContext.status, 400);

    // Team Room (global Whistle TEAM context): Team viewers only; the Red above closes it for the
    // suspended player alone, while the Coach is unaffected and Match Whistle stayed open for them.
    const teamRoom = (who: { cookie: string }, method: "GET" | "POST", body?: unknown) =>
      fetch(`${base}/api/v1/whistles/contexts/TEAM/${home.id}`, {
        method,
        headers: {
          origin: config.WEB_ORIGIN,
          "content-type": "application/json",
          cookie: who.cookie,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    assert.equal((await teamRoom(outsider, "GET")).status, 404);
    assert.equal((await teamRoom(outsider, "POST", { body: "hi" })).status, 404);
    const suspendedRead = await teamRoom(playerSession, "GET");
    assert.equal(suspendedRead.status, 403);
    assert.equal((await json(suspendedRead)).error.code, "TEAM_ROOM_SUSPENDED");
    assert.equal((await teamRoom(playerSession, "POST", { body: "let me in" })).status, 403);
    assert.equal((await teamRoom(homeCoach, "POST", { body: "Training 7pm" })).status, 201);
    const roomList = await json(await teamRoom(homeCoach, "GET"));
    assert.equal(roomList.items.length, 1);
    const boardActivity = await fetch(
      `${base}/api/v1/whistles/contexts/BOARD_ACTIVITY/${metadata.id}`,
      {
        headers: { origin: config.WEB_ORIGIN, cookie: homeCoach.cookie },
      },
    );
    assert.equal(boardActivity.status, 404);

    await db.teamGame.update({
      where: { id: gid },
      data: {
        scheduledAt: new Date(Date.now() + HOUR),
        endsAt: new Date(Date.now() + 3 * HOUR),
      },
    });
    const rescheduled = await json(await call(homeCoach, "GET", `/games/${gid}/match-whistle`));
    assert.ok(rescheduled.closesAt > whistle.closesAt);
    const missing = whistle.messages.find(({ id }: { id: string }) => id !== postedMessage.id);
    assert.ok(missing);
    await container.redis.command(["DEL", `whistle:body:${missing.id}`]);
    const newExpiry = new Date(rescheduled.closesAt);
    await container.teamGameMatchWhistleService.retainAfterScheduleChange(gid);
    await container.teamGameMatchWhistleService.retainAfterScheduleChange(gid);
    const retained = await json(await call(homeCoach, "GET", `/games/${gid}/match-whistle`));
    assert.deepEqual(
      retained.messages.map(({ id, expiresAt }: { id: string; expiresAt: string }) => [
        id,
        expiresAt,
      ]),
      [[postedMessage.id, rescheduled.closesAt]],
    );
    assert.equal(
      await container.redis.command(["PEXPIRETIME", `whistle:body:${postedMessage.id}`]),
      newExpiry.getTime(),
    );
    assert.equal(await container.redis.command(["GET", `whistle:body:${missing.id}`]), null);
    const cached = await call(homeCoach, "GET", `/games/${gid}/match-whistle`);
    assert.equal(cached.headers.get("cache-control"), "private, no-store");

    // "Load older": history beyond one page stays reachable through the canonical Whistle cursor.
    const older = Array.from({ length: 103 }, (_, index) => ({
      id: randomUUID(),
      authorUserId: target,
      contextType: "TEAM_GAME" as const,
      contextId: gid,
      createdAt: new Date(Date.now() - (200 - index) * 1000),
      expiresAt: newExpiry,
    }));
    await db.whistleMetadata.delete({ where: { id: missing.id } });
    await db.whistleMetadata.createMany({ data: older });
    for (const row of older) {
      await container.redis.command([
        "SET",
        `whistle:body:${row.id}`,
        `older ${row.id}`,
        "PXAT",
        String(newExpiry.getTime()),
      ]);
    }
    const pageOne = await json(await call(homeCoach, "GET", `/games/${gid}/match-whistle`));
    assert.equal(pageOne.messages.length, 100);
    assert.ok(pageOne.nextCursor);
    const pageTwo = await json(
      await call(
        homeCoach,
        "GET",
        `/games/${gid}/match-whistle?cursor=${encodeURIComponent(pageOne.nextCursor)}`,
      ),
    );
    assert.equal(pageTwo.messages.length, 4);
    assert.equal(pageTwo.nextCursor, null);
    const seen = new Set(
      [...pageOne.messages, ...pageTwo.messages].map((m: { id: string }) => m.id),
    );
    assert.equal(seen.size, 104);

    // Cancellation revokes access at once and a late retention call never extends a cancelled game.
    await db.teamGame.update({
      where: { id: gid },
      data: { scheduledAt: new Date(Date.now() + 10 * HOUR), endsAt: null },
    });
    await db.teamGame.update({ where: { id: gid }, data: { status: "CANCELLED" } });
    await container.teamGameMatchWhistleService.retainAfterScheduleChange(gid);
    assert.equal(
      await container.redis.command(["PEXPIRETIME", `whistle:body:${postedMessage.id}`]),
      newExpiry.getTime(),
    );
    assert.equal((await call(homeCoach, "GET", `/games/${gid}/match-whistle`)).status, 409);
    assert.equal(
      (await call(playerSession, "POST", `/games/${gid}/match-whistle/messages`, { body: "late" }))
        .status,
      409,
    );

    const voided = await call(homeCoach, "POST", `/${home.id}/discipline/${y2.red.id}/void`, {
      reason: "error",
    });
    assert.equal(voided.status, 200);
    assert.ok((await json(voided)).voidedAt);
  } finally {
    server.close();
  }
});
