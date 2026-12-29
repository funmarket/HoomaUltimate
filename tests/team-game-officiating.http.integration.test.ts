import { preparationCommand } from "./helpers/officiating-preparation.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import {
  officiatingStateSchema,
  type TeamGameOfficiatingSetupState,
} from "@hooma/contracts/officiating";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { PrismaTeamChallengeAcceptanceRepository } from "../apps/api/src/modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { expireRefereeBoards } from "../apps/worker/src/officiating/expire-referee-boards.js";
import { completeFinishedTeamGames } from "../apps/worker/src/teams/team-game-completion.js";
import { createFixtureSportingRecords } from "../apps/api/src/bootstrap/fixture-sporting-records.js";
import { playerScoreReader } from "./helpers/player-score.js";
import { makeTeamMatchReady } from "./helpers/team-match-ready.js";

const db = getDatabaseClient();
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: randomUUID(),
});

test("TeamGame officiating over HTTP: dual consent, frozen lineup, official result and abandoned closure", async (t) => {
  const previous = process.env.OFFICIATING_CONFIRMATION_ENABLED;
  process.env.OFFICIATING_CONFIRMATION_ENABLED = "true";
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  t.after(async () => {
    if (previous === undefined) delete process.env.OFFICIATING_CONFIRMATION_ENABLED;
    else process.env.OFFICIATING_CONFIRMATION_ENABLED = previous;
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const playerScore = playerScoreReader(db, container, origin);
  const suffix = randomUUID().slice(0, 8);
  const session = async (role: string) => {
    const username = `tg_${role}_${suffix}`;
    const response = await fetch(`${origin}/api/public/v1/auth/register`, {
      method: "POST",
      headers: {
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        loginUsername: username,
        displayUsername: username,
        displayName: role,
        password: randomUUID(),
      }),
    });
    assert.equal(response.status, 201, await response.clone().text());
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const { userId } = await db.webCredential.findUniqueOrThrow({
      where: { loginUsername: username },
    });
    return { cookie, userId, username };
  };
  const homeCoach = await session("home");
  const awayCoach = await session("away");
  const referee = await session("referee");
  await db.user.update({
    where: { id: referee.userId },
    data: { identities: ["REFEREE"] },
  });
  await db.userPresentation.update({
    where: { userId: referee.userId },
    data: { refereeDirectoryOptIn: true },
  });
  const generalReferee = await session("general_referee");
  const reviewer = await session("reviewer");
  const replacement = await session("replacement");
  const outsider = await session("outsider");

  const teams = await Promise.all(
    [homeCoach, awayCoach].map(async (coach, side) => {
      const team = await db.team.create({
        data: {
          slug: `board-${suffix}-${side}`,
          name: `Board Team ${side}`,
          createdByUserId: coach.userId,
        },
      });
      await db.teamResponsibilityAssignment.create({
        data: { teamId: team.id, userId: coach.userId, role: "COACH" },
      });
      await makeTeamMatchReady(db, team.id, coach.userId);
      return team;
    }),
  );
  const [home, away] = teams;
  assert.ok(home && away);
  const gameIds: string[] = [];
  t.after(async () => {
    await db.$transaction([
      db.teamGameOfficialResult.deleteMany({
        where: { gameId: { in: gameIds } },
      }),
      db.officiatingMatch.deleteMany({
        where: { teamGameId: { in: gameIds } },
      }),
      db.teamGameOfficiatingAgreement.deleteMany({
        where: { gameId: { in: gameIds } },
      }),
      db.team.deleteMany({
        where: { id: { in: teams.map((team) => team.id) } },
      }),
    ]);
  });

  async function fixture() {
    const challenge = await db.teamChallenge.create({
      data: {
        challengerTeamId: home!.id,
        challengedTeamId: away!.id,
        createdByUserId: homeCoach.userId,
        format: "FIVE_V_FIVE",
      },
    });
    await new PrismaTeamChallengeAcceptanceRepository(db).accept(challenge.id, homeCoach.userId);
    const initial = await db.teamGame.findFirstOrThrow({
      where: { challengeId: challenge.id },
    });
    gameIds.push(initial.id);
    return db.teamGame.update({
      where: { id: initial.id },
      data: {
        status: "CONFIRMED",
        scheduledAt: new Date(Date.now() - 10 * 3_600_000),
        endsAt: new Date(Date.now() - 9 * 3_600_000),
      },
    });
  }

  async function call(
    user: { cookie: string } | null,
    path: string,
    body?: object,
    status = 200,
    method = "POST",
  ) {
    const res = await fetch(
      `${origin}/api/v1${path.startsWith("/officiating/") ? path : `/teams${path}`}`,
      {
        method: body === undefined ? "GET" : method,
        headers: {
          origin: config.WEB_ORIGIN,
          "content-type": "application/json",
          ...(user ? { cookie: user.cookie } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
    );
    const raw = await res.text();
    assert.equal(res.status, status, `${path}: ${raw}`);
    return JSON.parse(raw) as unknown;
  }

  async function start(gameId: string, testLateEdit: boolean, sheetCount = 2) {
    const path = `/games/${gameId}/referee`;
    const setup = async (actor: typeof homeCoach, input: object, status = 200) =>
      (await call(actor, `${path}/setup`, input, status)) as TeamGameOfficiatingSetupState;
    const command = async (actor: typeof homeCoach, endpoint: string, input: object) =>
      officiatingStateSchema.parse(await call(actor, `${path}/${endpoint}`, input));
    const readBoard = async (actor: typeof homeCoach) =>
      officiatingStateSchema.parse(await call(actor, path));

    await call(null, path, undefined, 401);
    await call(outsider, `${path}/setup`, undefined, 404);
    await setup(
      homeCoach,
      {
        command: "PROPOSE",
        expectedRevision: 0,
        refereeUserId: referee.userId,
        reviewerUserId: awayCoach.userId,
      },
      409,
    );
    let state = await setup(homeCoach, {
      command: "PROPOSE",
      expectedRevision: 0,
      refereeUserId: referee.userId,
      reviewerUserId: reviewer.userId,
    });
    assert.deepEqual(state.agreed, { HOME: true, AWAY: false });
    assert.equal((await readBoard(referee)).assignment, null);
    await setup(homeCoach, { command: "APPROVE", expectedRevision: state.revision }, 409);
    state = await setup(awayCoach, {
      command: "APPROVE",
      expectedRevision: state.revision,
    });
    let board = await readBoard(referee);
    assert.equal(board.assignment?.status, "PENDING");
    if (testLateEdit) {
      board = await command(referee, "appointment/response", {
        decision: "DECLINE",
        expectedRevision: board.revision,
      });
      assert.equal(board.enabled, false);
      state = (await call(homeCoach, `${path}/setup`)) as TeamGameOfficiatingSetupState;
      assert.deepEqual(state.agreed, { HOME: false, AWAY: false });
      state = await setup(homeCoach, {
        command: "PROPOSE",
        expectedRevision: state.revision,
        refereeUserId: referee.userId,
        reviewerUserId: reviewer.userId,
      });
      state = await setup(awayCoach, {
        command: "APPROVE",
        expectedRevision: state.revision,
      });
      board = await readBoard(referee);
    }
    board = await command(referee, "appointment/response", {
      decision: "ACCEPT",
      expectedRevision: board.revision,
    });
    board = await command(referee, "period", preparationCommand(board.revision));
    assert.equal(board.preparation?.roster.HOME.length, 5);
    assert.equal(board.preparation?.roster.AWAY.length, 5);
    assert.equal(board.viewer.canKickoff, true, "lineup confirmations do not gate kickoff");
    state = await setup(homeCoach, {
      command: "READY",
      expectedRevision: state.revision,
    });
    state = await setup(awayCoach, {
      command: "READY",
      expectedRevision: state.revision,
    });
    assert.deepEqual(state.ready, { HOME: true, AWAY: true });
    assert.equal(state.canKickoff, false, "a coach is not the assigned referee");
    assert.equal(
      ((await call(referee, `${path}/setup`)) as TeamGameOfficiatingSetupState).canKickoff,
      true,
    );
    if (testLateEdit) {
      const formation = await db.teamGameFormation.findFirstOrThrow({
        where: { gameId, side: "HOME", isCurrent: true },
        include: { slots: { orderBy: { sortOrder: "asc" } } },
      });
      await call(
        homeCoach,
        `/games/${gameId}/sides/HOME/formation`,
        {
          name: "Updated starters",
          formation: "2-2",
          matchFormat: formation.matchFormat,
          published: true,
          bench: [],
          slots: formation.slots.map(({ participantId, x, y }, index) => ({
            participantId,
            position: index === 0 ? "GK" : "ANY",
            x,
            y,
          })),
        },
        200,
        "PUT",
      );
      const afterEdit = (await call(referee, `${path}/setup`)) as TeamGameOfficiatingSetupState;
      assert.equal(afterEdit.ready.HOME, false, "the old digest is stale");
      assert.equal(afterEdit.canKickoff, true);
    }
    if (sheetCount < 2) {
      const scheduledAt = new Date(Date.now() + 60 * 60 * 1000);
      await db.teamGame.update({
        where: { id: gameId },
        data: { scheduledAt, endsAt: new Date(scheduledAt.getTime() + 60 * 60 * 1000) },
      });
      await db.teamGameFormation.updateMany({
        where: { gameId, ...(sheetCount === 1 ? { side: "AWAY" as const } : {}) },
        data: { published: false },
      });
      // The Board already has an accepted referee. A missing coach acknowledgment must not gate kickoff.
      await db.teamGameOfficiatingAgreement.update({
        where: { gameId },
        data: { homeApprovedBy: null, awayApprovedBy: null },
      });
      board = await readBoard(referee);
      assert.equal(board.preparation?.rosterReady, false);
      assert.equal(board.viewer.canKickoff, true);
    }
    board = await command(referee, "period", {
      command: "KICKOFF",
      expectedRevision: board.revision,
    });
    assert.equal(board.lineup.home.players.length, sheetCount > 0 ? 5 : 0);
    assert.equal(board.lineup.away.players.length, sheetCount > 1 ? 5 : 0);
    assert.equal(board.phase, "FIRST_HALF");
    assert.equal(board.teamGameId, gameId);
    assert.equal(board.tournamentId, null);
    return { path, setup, command, board };
  }

  const generalGame = await fixture();
  const generalPath = `/games/${generalGame.id}/referee/setup`;
  const boardPath = `/games/${generalGame.id}/referee`;
  const generalProposal = {
    command: "PROPOSE",
    expectedRevision: 0,
    refereeUsername: generalReferee.username,
    reviewerUsername: `@${reviewer.username}`,
  };
  await call(outsider, generalPath, generalProposal, 404);
  await call(
    homeCoach,
    generalPath,
    {
      ...generalProposal,
      refereeUsername: `missing_${suffix}`,
    },
    409,
  );
  assert.equal(
    ((await call(homeCoach, generalPath, undefined)) as TeamGameOfficiatingSetupState).revision,
    0,
  );
  await call(
    homeCoach,
    generalPath,
    { ...generalProposal, reviewerUsername: homeCoach.username },
    409,
  );
  await call(
    homeCoach,
    generalPath,
    { ...generalProposal, reviewerUsername: generalReferee.username },
    409,
  );
  let generalState = (await call(
    homeCoach,
    generalPath,
    generalProposal,
  )) as TeamGameOfficiatingSetupState;
  generalState = (await call(awayCoach, generalPath, {
    command: "APPROVE",
    expectedRevision: generalState.revision,
  })) as TeamGameOfficiatingSetupState;
  assert.equal(generalState.refereeUserId, generalReferee.userId);
  assert.equal(generalState.reviewerUserId, reviewer.userId);
  assert.ok(generalState.reviewerName?.includes(`@${reviewer.username}`));
  assert.equal(
    ((await call(homeCoach, generalPath, undefined)) as TeamGameOfficiatingSetupState)
      .refereeUserId,
    generalReferee.userId,
    "an active account selected by username persists on readback without directory opt-in",
  );
  let generalBoard = officiatingStateSchema.parse(await call(generalReferee, boardPath));
  assert.equal(generalBoard.assignment?.officialName, "general_referee");
  generalBoard = officiatingStateSchema.parse(
    await call(generalReferee, `${boardPath}/appointment/response`, {
      decision: "ACCEPT",
      expectedRevision: generalBoard.revision,
    }),
  );
  const replacementReferee = await session("replacement_referee");
  generalState = (await call(homeCoach, generalPath, {
    command: "PROPOSE",
    expectedRevision: generalState.revision,
    refereeUsername: replacementReferee.username,
    reviewerUserId: reviewer.userId,
  })) as TeamGameOfficiatingSetupState;
  generalState = (await call(awayCoach, generalPath, {
    command: "APPROVE",
    expectedRevision: generalState.revision,
  })) as TeamGameOfficiatingSetupState;
  assert.equal(generalState.refereeUserId, replacementReferee.userId);
  assert.equal(
    ((await call(homeCoach, generalPath, undefined)) as TeamGameOfficiatingSetupState)
      .refereeUserId,
    replacementReferee.userId,
  );
  await call(
    generalReferee,
    `${boardPath}/period`,
    { command: "KICKOFF", expectedRevision: generalBoard.revision },
    404,
  );
  generalBoard = officiatingStateSchema.parse(await call(replacementReferee, boardPath));
  assert.equal(generalBoard.assignment?.status, "PENDING");
  generalBoard = officiatingStateSchema.parse(
    await call(replacementReferee, `${boardPath}/appointment/response`, {
      decision: "ACCEPT",
      expectedRevision: generalBoard.revision,
    }),
  );
  generalState = (await call(homeCoach, generalPath)) as TeamGameOfficiatingSetupState;
  generalState = (await call(homeCoach, generalPath, {
    command: "READY",
    expectedRevision: generalState.revision,
  })) as TeamGameOfficiatingSetupState;
  generalState = (await call(awayCoach, generalPath, {
    command: "READY",
    expectedRevision: generalState.revision,
  })) as TeamGameOfficiatingSetupState;
  const raceRequest = (user: typeof homeCoach, path: string, body: object) =>
    fetch(`${origin}/api/v1/teams${path}`, {
      method: "POST",
      headers: {
        origin: config.WEB_ORIGIN,
        "content-type": "application/json",
        cookie: user.cookie,
      },
      body: JSON.stringify(body),
    });
  generalBoard = officiatingStateSchema.parse(
    await call(
      replacementReferee,
      `${boardPath}/period`,
      preparationCommand(generalBoard.revision),
    ),
  );
  const [kickoffRace, proposalRace] = await Promise.all([
    raceRequest(replacementReferee, `${boardPath}/period`, {
      command: "KICKOFF",
      expectedRevision: generalBoard.revision,
    }),
    raceRequest(homeCoach, generalPath, {
      command: "PROPOSE",
      expectedRevision: generalState.revision,
      refereeUsername: generalReferee.username,
      reviewerUserId: reviewer.userId,
    }),
  ]);
  assert.equal(
    [kickoffRace.status, proposalRace.status].filter((status) => status === 200).length,
    1,
  );
  assert.ok(
    [403, 404, 409].includes(kickoffRace.status === 200 ? proposalRace.status : kickoffRace.status),
  );
  if (proposalRace.status === 200) {
    generalState = (await proposalRace.json()) as TeamGameOfficiatingSetupState;
    generalState = (await call(homeCoach, generalPath, {
      command: "PROPOSE",
      expectedRevision: generalState.revision,
      refereeUsername: replacementReferee.username,
      reviewerUserId: reviewer.userId,
    })) as TeamGameOfficiatingSetupState;
    generalState = (await call(awayCoach, generalPath, {
      command: "APPROVE",
      expectedRevision: generalState.revision,
    })) as TeamGameOfficiatingSetupState;
    generalBoard = officiatingStateSchema.parse(await call(replacementReferee, boardPath));
    generalBoard = officiatingStateSchema.parse(
      await call(replacementReferee, `${boardPath}/appointment/response`, {
        decision: "ACCEPT",
        expectedRevision: generalBoard.revision,
      }),
    );
    generalState = (await call(homeCoach, generalPath, {
      command: "READY",
      expectedRevision: generalState.revision,
    })) as TeamGameOfficiatingSetupState;
    generalState = (await call(awayCoach, generalPath, {
      command: "READY",
      expectedRevision: generalState.revision,
    })) as TeamGameOfficiatingSetupState;
    generalBoard = officiatingStateSchema.parse(
      await call(replacementReferee, `${boardPath}/period`, {
        command: "KICKOFF",
        expectedRevision: generalBoard.revision,
      }),
    );
  } else generalBoard = officiatingStateSchema.parse(await kickoffRace.json());

  await call(
    homeCoach,
    generalPath,
    {
      command: "PROPOSE",
      expectedRevision: generalState.revision,
      refereeUsername: generalReferee.username,
      reviewerUserId: reviewer.userId,
    },
    409,
  );
  assert.equal(
    ((await call(homeCoach, generalPath, undefined)) as TeamGameOfficiatingSetupState)
      .refereeUserId,
    replacementReferee.userId,
    "post-kickoff reassignment is refused without changing the appointed official",
  );

  // The isolated reassignment journey must not contribute a second live match
  // to the career and team aggregate assertions below.
  assert.ok(generalGame.challengeId);
  await db.$transaction([
    db.officiatingMatch.deleteMany({ where: { teamGameId: generalGame.id } }),
    db.teamGameOfficiatingAgreement.delete({ where: { gameId: generalGame.id } }),
    db.teamChallenge.delete({ where: { id: generalGame.challengeId } }),
  ]);

  const pickerGame = await fixture();
  const pickerPath = `/games/${pickerGame.id}/referee/setup`;
  await db.teamPlayer.create({
    data: { teamId: home!.id, userId: outsider.userId },
  });
  await db.teamResponsibilityAssignment.create({
    data: { teamId: home!.id, userId: replacement.userId, role: "ASSISTANT" },
  });
  const contextual = (await call(homeCoach, pickerPath)) as TeamGameOfficiatingSetupState;
  assert.ok(
    contextual.appointmentCandidates?.some(
      (candidate) => candidate.username === homeCoach.username && candidate.roles.includes("COACH"),
    ),
  );
  assert.ok(
    contextual.appointmentCandidates?.some(
      (candidate) =>
        candidate.username === replacement.username && candidate.roles.includes("MANAGER"),
    ),
  );
  assert.ok(
    contextual.appointmentCandidates?.some(
      (candidate) => candidate.username === outsider.username && candidate.roles.includes("PLAYER"),
    ),
  );
  assert.ok(contextual.appointmentCandidates?.every((candidate) => !("userId" in candidate)));
  const proposalBody = {
    command: "PROPOSE",
    expectedRevision: 0,
    refereeUsername: `tg_referee_${suffix}`,
    reviewerUserId: reviewer.userId,
  };
  await call(outsider, pickerPath, proposalBody, 404);
  assert.equal(
    await db.teamGameOfficiatingAgreement.findUnique({
      where: { gameId: pickerGame.id },
    }),
    null,
    "an ordinary roster player cannot create the proposal",
  );
  let pickerRevision = 0;
  for (const candidate of [homeCoach, replacement, outsider]) {
    const proposed = (await call(homeCoach, pickerPath, {
      ...proposalBody,
      refereeUsername: candidate.username,
      expectedRevision: pickerRevision,
    })) as TeamGameOfficiatingSetupState;
    const approved = (await call(awayCoach, pickerPath, {
      command: "APPROVE",
      expectedRevision: proposed.revision,
    })) as TeamGameOfficiatingSetupState;
    assert.equal(approved.refereeUserId, candidate.userId);
    pickerRevision = approved.revision;
  }
  await db.userPresentation.update({
    where: { userId: referee.userId },
    data: { refereeDirectoryOptIn: false },
  });
  const selected = (await call(homeCoach, pickerPath, {
    ...proposalBody,
    expectedRevision: pickerRevision,
  })) as TeamGameOfficiatingSetupState;
  assert.equal(
    selected.refereeUserId,
    referee.userId,
    "directory opt-out does not disable appointment by active username",
  );
  assert.equal(selected.reviewerUserId, reviewer.userId);
  assert.deepEqual(selected.agreed, { HOME: true, AWAY: false });
  const reloaded = (await call(homeCoach, pickerPath, undefined)) as TeamGameOfficiatingSetupState;
  assert.equal(
    reloaded.refereeUserId,
    referee.userId,
    "the selected canonical referee survives reload",
  );
  assert.equal(reloaded.reviewerUserId, reviewer.userId);
  assert.deepEqual(reloaded.agreed, { HOME: true, AWAY: false });
  const staleGame = await fixture();
  const stalePath = `/games/${staleGame.id}/referee/setup`;
  const sanction = await db.userSanction.create({
    data: {
      targetUserId: referee.userId,
      actorUserId: reviewer.userId,
      actionType: "ACCOUNT_DISABLED",
      reason: "Integration fixture: disabled referee account",
    },
  });
  t.after(async () => {
    await db.userSanction.delete({ where: { id: sanction.id } });
  });
  await call(homeCoach, stalePath, { ...proposalBody, expectedRevision: 0 }, 409);
  assert.equal(
    await db.teamGameOfficiatingAgreement.findUnique({
      where: { gameId: staleGame.id },
    }),
    null,
    "account disablement prevents persistence",
  );
  await db.userSanction.update({
    where: { id: sanction.id },
    data: { clearedAt: new Date(), clearedByUserId: reviewer.userId },
  });
  await db.userPresentation.update({
    where: { userId: referee.userId },
    data: { refereeDirectoryOptIn: true },
  });

  const played = await fixture();
  const journey = await start(played.id, true);
  let playedBoard = journey.board;
  await call(outsider, journey.path, undefined, 404);
  playedBoard = await journey.command(referee, "stoppage", {
    command: "START",
    reason: "INJURY",
    commandKey: randomUUID(),
    expectedRevision: playedBoard.revision,
  });
  const stoppageId = playedBoard.stoppage!.id;
  assert.equal(playedBoard.stoppage?.reason, "INJURY");
  await call(
    referee,
    `${journey.path}/stoppage`,
    {
      command: "SET_REASON",
      stoppageId,
      reason: "WEATHER",
      commandKey: randomUUID(),
      expectedRevision: playedBoard.revision,
    },
    400,
  );
  await call(
    homeCoach,
    `${journey.path}/stoppage`,
    {
      command: "SET_REASON",
      stoppageId,
      reason: "DISCIPLINE",
      commandKey: randomUUID(),
      expectedRevision: playedBoard.revision,
    },
    403,
  );
  const lateReason = {
    command: "SET_REASON",
    stoppageId,
    reason: "SUBSTITUTION",
    commandKey: randomUUID(),
    expectedRevision: playedBoard.revision,
  } as const;
  const reasoned = await journey.command(referee, "stoppage", lateReason);
  assert.equal(reasoned.stoppage?.id, stoppageId);
  assert.equal(reasoned.stoppage?.reason, "SUBSTITUTION");
  const sameReasonRetry = await journey.command(referee, "stoppage", {
    ...lateReason,
    expectedRevision: playedBoard.revision,
  });
  assert.equal(sameReasonRetry.revision, reasoned.revision);
  await call(
    referee,
    `${journey.path}/stoppage`,
    { ...lateReason, reason: "OTHER", expectedRevision: reasoned.revision },
    409,
  );
  playedBoard = await journey.command(referee, "stoppage", {
    command: "END",
    stoppageId,
    commandKey: randomUUID(),
    expectedRevision: reasoned.revision,
  });
  assert.equal(playedBoard.stoppage, null);
  assert.equal(
    playedBoard.stoppageHistory?.find((row) => row.id === stoppageId)?.reason,
    "SUBSTITUTION",
  );
  const reasonReadback = officiatingStateSchema.parse(await call(referee, journey.path));
  assert.equal(
    reasonReadback.stoppageHistory?.find((row) => row.id === stoppageId)?.reason,
    "SUBSTITUTION",
  );
  const scorer = playedBoard.lineup.home.players[0]!.userId;
  // A late roster edit does not rewrite the officiated roster or Teams' eventual appearance facts.
  await db.teamGameParticipant.update({
    where: { gameId_userId: { gameId: played.id, userId: scorer } },
    data: { removedAt: new Date() },
  });
  await call(
    referee,
    `${journey.path}/events`,
    {
      kind: "GOAL",
      side: "HOME",
      playerUserId: outsider.userId,
      commandKey: randomUUID(),
      expectedRevision: playedBoard.revision,
    },
    422,
  );
  playedBoard = await journey.command(referee, "events", {
    kind: "GOAL",
    side: "HOME",
    playerUserId: null,
    commandKey: randomUUID(),
    expectedRevision: playedBoard.revision,
  });
  const original = playedBoard.timeline.find((event) => event.kind === "GOAL")!;
  const assister = playedBoard.lineup.home.players[1]!.userId;
  // A side-only goal credits nobody. Columns: score, goals, yellow, red, live matches.
  assert.deepEqual(await playerScore(scorer), [50, 0, 0, 0, 1]);
  const correction = {
    kind: "GOAL",
    side: "HOME",
    playerUserId: scorer,
    assistUserId: assister,
    correctsEventId: original.id,
    commandKey: randomUUID(),
    expectedRevision: playedBoard.revision,
  };
  await call(homeCoach, `${journey.path}/events`, correction, 403);
  playedBoard = await journey.command(referee, "events", correction);
  const corrected = playedBoard.timeline.find((event) => event.id === original.id)!;
  assert.equal(corrected.playerUserId, scorer);
  assert.equal(corrected.corrected, true);
  assert.equal(playedBoard.timeline.filter((event) => event.kind === "GOAL").length, 1);
  assert.equal(
    await db.officiatingEvent.count({
      where: { correctsEventId: original.id },
    }),
    1,
  );
  await journey.command(referee, "events", correction);
  assert.equal(
    await db.officiatingEvent.count({
      where: { correctsEventId: original.id },
    }),
    1,
  );
  assert.deepEqual(await playerScore(scorer), [75, 1, 0, 0, 1], "counts before Full Time");
  for (const card of [
    { side: "HOME", playerUserId: null, cardKind: "YELLOW" },
    { side: "HOME", playerUserId: scorer, cardKind: "YELLOW" },
    { side: "HOME", playerUserId: assister, cardKind: "RED" },
  ])
    playedBoard = await journey.command(referee, "events", {
      kind: "CARD",
      ...card,
      foulEventId: null,
      commandKey: randomUUID(),
      expectedRevision: playedBoard.revision,
    });
  assert.deepEqual(await playerScore(scorer), [62, 1, 1, 0, 1]);
  assert.deepEqual(await playerScore(assister), [33, 0, 0, 1, 1]);
  const liveTeam = (await call(homeCoach, `/officiating/records/teams/${teams[0]!.id}`)) as Record<
    string,
    number
  >;
  assert.equal(liveTeam.goals, 1);
  assert.equal(liveTeam.assists, 1);
  assert.equal(liveTeam.playedMatches, 0);
  await call(outsider, `/officiating/records/teams/${teams[0]!.id}`, undefined, 404);
  playedBoard = await journey.command(referee, "period", {
    command: "PAUSE",
    expectedRevision: playedBoard.revision,
  });
  assert.ok(playedBoard.pausedAt);
  assert.equal(playedBoard.clockRunning, false);
  assert.equal(playedBoard.score.home, 1);
  const reloadedBoard = officiatingStateSchema.parse(await call(referee, journey.path));
  assert.equal(reloadedBoard.clockSeconds, playedBoard.clockSeconds);
  assert.equal(reloadedBoard.pausedAt, playedBoard.pausedAt);
  playedBoard = await journey.command(referee, "period", {
    command: "RESUME",
    expectedRevision: playedBoard.revision,
  });
  assert.equal(playedBoard.pausedAt, null);
  assert.equal(playedBoard.clockRunning, true);
  for (const command of ["END_FIRST_PERIOD", "START_SECOND_HALF"] as const) {
    playedBoard = await journey.command(referee, "period", {
      command,
      expectedRevision: playedBoard.revision,
    });
  }
  const end = { command: "FULL_TIME", expectedRevision: playedBoard.revision };
  await call(homeCoach, `${journey.path}/period`, end, 403);
  const [review, whistleReplay] = await Promise.all([
    journey.command(referee, "period", end),
    journey.command(referee, "period", end),
  ]);
  assert.equal(review.report?.status, "SUBMITTED");
  assert.equal(whistleReplay.revision, review.revision);
  assert.equal(review.score.home, 1);
  assert.equal(review.clockRunning, false);
  assert.equal(review.viewer.canControl, false);
  assert.equal(review.viewer.canCorrectReview, true);
  assert.equal(await db.teamGameOfficialResult.count({ where: { gameId: played.id } }), 0);
  await completeFinishedTeamGames(db);
  assert.equal(
    (await db.teamGame.findUniqueOrThrow({ where: { id: played.id } })).status,
    "CONFIRMED",
  );
  assert.deepEqual(await call(homeCoach, `/officiating/records/games/${played.id}`), {
    status: "REVIEW",
    score: { home: 1, away: 0 },
  });
  assert.partialDeepStrictEqual(
    await call(homeCoach, `/officiating/records/teams/${teams[0]!.id}`),
    {
      playedMatches: 0,
      liveMatches: 1,
      goals: 1,
      assists: 1,
    },
  );
  await call(
    referee,
    `${journey.path}/events`,
    {
      kind: "GOAL",
      side: "HOME",
      playerUserId: null,
      commandKey: randomUUID(),
      expectedRevision: review.revision,
    },
    409,
  );
  const reassigned = await journey.command(referee, "events", {
    ...correction,
    playerUserId: assister,
    assistUserId: null,
    commandKey: randomUUID(),
    expectedRevision: review.revision,
  });
  assert.deepEqual(await playerScore(scorer), [43, 0, 1, 0, 1]);
  assert.deepEqual(await playerScore(assister), [55, 1, 0, 1, 1]);
  const reviewCorrection = {
    ...correction,
    assistUserId: null,
    commandKey: randomUUID(),
    expectedRevision: reassigned.revision,
  };
  await call(homeCoach, `${journey.path}/events`, reviewCorrection, 403);
  const revised = await journey.command(referee, "events", reviewCorrection);
  assert.equal(revised.score.home, 1);
  assert.equal(revised.timeline.find((event) => event.id === original.id)?.assistName, null);
  const seal = { command: "SEAL_REPORT", expectedRevision: revised.revision };
  await call(homeCoach, `${journey.path}/period`, seal, 403);
  await call(
    referee,
    `${journey.path}/period`,
    { ...seal, expectedRevision: review.revision },
    409,
  );
  assert.deepEqual(await playerScore(scorer), [62, 1, 1, 0, 1]);
  // Seal while a read already holds the live Board: that read must return the official row only.
  let sealing: Promise<Awaited<ReturnType<typeof journey.command>>[]> | undefined;
  const { store } = container.teamGameOfficiating;
  const sealingStore: typeof store = Object.create(store);
  sealingStore.readBoard = async (gameId) => {
    const snapshot = await store.readBoard(gameId);
    if (gameId === played.id) {
      sealing ??= Promise.all([
        journey.command(referee, "period", seal),
        journey.command(referee, "period", seal),
      ]);
      await sealing;
    }
    return snapshot;
  };
  const racing = await createFixtureSportingRecords(db, sealingStore, store)(scorer);
  assert.ok(sealing);
  const [finished, replay] = await sealing;
  assert.ok(finished && replay);
  assert.equal(racing.live.filter(({ matchId }) => matchId === played.id).length, 0);
  assert.deepEqual(
    racing.final.map(({ matchId, goals, yellowCards }) => [matchId, goals, yellowCards]),
    [[played.id, 1, 1]],
  );
  assert.deepEqual(await playerScore(scorer), [62, 1, 1, 0, 0], "sealing never counts twice");
  assert.deepEqual(await playerScore(assister), [33, 0, 0, 1, 0]);
  assert.equal(finished.report?.status, "CONFIRMED");
  assert.equal(replay.report?.factsDigest, finished.report?.factsDigest);
  assert.equal(finished.viewer.canCorrectReview, false);
  const completedSetup = (await call(
    referee,
    `${journey.path}/setup`,
  )) as TeamGameOfficiatingSetupState;
  assert.equal(completedSetup.status, "CLOSED");
  assert.equal(completedSetup.canKickoff, false);
  assert.deepEqual(completedSetup.ready, { HOME: true, AWAY: true });
  const closedBoard = officiatingStateSchema.parse(await call(referee, journey.path));
  assert.equal(closedBoard.report?.status, "CONFIRMED");
  assert.equal(closedBoard.viewer.canControl, false);
  await call(
    referee,
    `${journey.path}/events`,
    {
      ...correction,
      commandKey: randomUUID(),
      expectedRevision: finished.revision,
    },
    409,
  );
  await completeFinishedTeamGames(db);
  assert.equal(
    (await db.teamGame.findUniqueOrThrow({ where: { id: played.id } })).status,
    "COMPLETED",
  );
  const result = await db.teamGameOfficialResult.findFirstOrThrow({
    where: { gameId: played.id },
    include: { facts: true },
  });
  const report = await db.officiatingReport.findUniqueOrThrow({
    where: { id: result.reportRef },
  });
  assert.equal(report.confirmedByUserId, referee.userId);
  assert.equal(report.status, "CONFIRMED");
  assert.equal(result.homeScore, 1);
  assert.ok(result.facts.some((fact) => fact.userId === assister && fact.assists === 0));
  const finalTeam = (await call(homeCoach, `/officiating/records/teams/${teams[0]!.id}`)) as Record<
    string,
    number
  >;
  assert.equal(finalTeam.goals, 1);
  assert.equal(finalTeam.assists, 0);
  assert.equal(finalTeam.wins, 1);
  assert.equal(finalTeam.liveMatches, 0);
  const season = played.scheduledAt!.getUTCFullYear();
  const [publicStats, standings] = await Promise.all([
    fetch(`${origin}/api/public/v1/teams/${home!.id}/season-statistics?season=${season}`),
    fetch(`${origin}/api/public/v1/arena/leaderboard/table?season=${season}`),
  ]);
  assert.equal(publicStats.status, 200);
  assert.equal(standings.status, 200);
  const { stats } = await publicStats.json();
  const row = (await standings.json()).items.find(
    (item: { team: { id: string } }) => item.team.id === home!.id,
  );
  assert.ok(row);
  const { rank, ...shared } = row;
  assert.ok(rank >= 1);
  assert.deepEqual(stats, shared);
  assert.equal(stats.played, 1);
  assert.equal(stats.points, 3);

  assert.ok(result.facts.some((fact) => fact.userId === scorer && fact.goals === 1));
  assert.equal(await db.teamGameOfficialResult.count({ where: { gameId: played.id } }), 1);

  const resumableGame = await fixture();
  const resumable = await start(resumableGame.id, false, 0);
  let resumableState = officiatingStateSchema.parse(await call(referee, resumable.path));
  resumableState = await resumable.command(referee, "period", {
    command: "PAUSE",
    expectedRevision: resumableState.revision,
  });
  const pausedBoard = await db.officiatingMatch.findUniqueOrThrow({
    where: { teamGameId: resumableGame.id },
  });
  assert.ok(pausedBoard.remainingOperationalMs! > 0);
  resumableState = await resumable.command(referee, "period", {
    command: "RESUME",
    expectedRevision: resumableState.revision,
  });
  const resumedBoard = await db.officiatingMatch.findUniqueOrThrow({
    where: { teamGameId: resumableGame.id },
  });
  assert.equal(
    resumedBoard.operationalDeadlineAt!.getTime() - resumedBoard.periodStartedAt!.getTime(),
    pausedBoard.remainingOperationalMs,
  );
  assert.equal(resumableState.pausedAt, null);
  assert.equal(
    (await db.teamGame.findUniqueOrThrow({ where: { id: resumableGame.id } })).status,
    "CONFIRMED",
  );

  for (const pause of [false, true]) {
    const expiringGame = await fixture();
    const expiring = await start(expiringGame.id, false);
    let state = officiatingStateSchema.parse(await call(referee, expiring.path));
    const expiringScorer = state.lineup.home.players[0]!.userId;
    const expiringAssister = state.lineup.home.players[1]!.userId;
    state = await expiring.command(referee, "events", {
      kind: "GOAL",
      side: "HOME",
      playerUserId: expiringScorer,
      assistUserId: expiringAssister,
      commandKey: randomUUID(),
      expectedRevision: state.revision,
    });
    if (pause) {
      state = await expiring.command(referee, "period", {
        command: "PAUSE",
        expectedRevision: state.revision,
      });
      assert.ok(state.pausedAt);
    }
    const boardRow = await db.officiatingMatch.findUniqueOrThrow({
      where: { teamGameId: expiringGame.id },
    });
    const deadline = boardRow.operationalDeadlineAt!;
    const anchor = pause ? boardRow.pausedAt! : boardRow.kickedOffAt!;
    assert.equal(deadline.getTime() - anchor.getTime(), 180 * 60 * 1000);
    await expireRefereeBoards(db, new Date(deadline.getTime() - 1));
    assert.equal(
      (
        await db.officiatingMatch.findUniqueOrThrow({
          where: { id: boardRow.id },
        })
      ).timedOutAt,
      null,
    );
    await Promise.all([expireRefereeBoards(db, deadline), expireRefereeBoards(db, deadline)]);
    const expired = officiatingStateSchema.parse(await call(referee, expiring.path));
    assert.equal(expired.timedOutAt, deadline.toISOString());
    assert.equal(expired.clockRunning, false);
    assert.equal(expired.phase, "FULL_TIME");
    assert.equal(expired.viewer.canControl, false);
    assert.equal(expired.report?.status, "SUBMITTED");
    assert.equal(
      await db.teamGameOfficialResult.count({
        where: { gameId: expiringGame.id },
      }),
      0,
    );
    const reviewDeadline = new Date(expired.reviewDeadlineAt!);
    assert.equal(reviewDeadline.getTime() - deadline.getTime(), 2 * 60 * 60 * 1000);
    await expireRefereeBoards(db, new Date(reviewDeadline.getTime() - 1));
    assert.equal(
      await db.teamGameOfficialResult.count({
        where: { gameId: expiringGame.id },
      }),
      0,
    );
    if (pause) {
      // The referee and the deadline Worker share the owner lock, even when racing to seal.
      await Promise.all([
        expireRefereeBoards(db, reviewDeadline),
        expiring.command(referee, "period", {
          command: "SEAL_REPORT",
          expectedRevision: expired.revision,
        }),
      ]);
    } else {
      await expireRefereeBoards(db, reviewDeadline);
    }
    assert.equal(expired.score.home, 1);
    if (pause) assert.equal(expired.clockSeconds, state.clockSeconds);
    const official = await db.teamGameOfficialResult.findMany({
      where: { gameId: expiringGame.id },
      include: { facts: true },
    });
    assert.equal(official.length, 1);
    assert.equal(official[0]!.homeScore, 1);
    assert.equal(official[0]!.awayScore, 0);
    assert.ok(
      official[0]!.facts.some((fact) => fact.userId === expiringScorer && fact.goals === 1),
    );
    assert.ok(
      official[0]!.facts.some((fact) => fact.userId === expiringAssister && fact.assists === 1),
    );
    const expiryReport = await db.officiatingReport.findUniqueOrThrow({
      where: { id: official[0]!.reportRef },
    });
    assert.equal(expiryReport.officiatingMatchId, boardRow.id);
    if (!pause) {
      assert.equal(expiryReport.confirmedAt?.toISOString(), reviewDeadline.toISOString());
      assert.equal(expiryReport.confirmedByUserId, null);
      const automatic = await db.officiatingReportAction.findFirstOrThrow({
        where: { reportId: expiryReport.id, action: "CONFIRMED" },
      });
      assert.equal(automatic.actorUserId, null);
    }
    assert.equal(await expireRefereeBoards(db, deadline), 0);
    assert.equal(
      (await db.teamGame.findUniqueOrThrow({ where: { id: expiringGame.id } })).status,
      "COMPLETED",
    );
    const rejection = await call(
      referee,
      `${expiring.path}/period`,
      { command: "FULL_TIME", expectedRevision: expired.revision },
      409,
    );
    assert.partialDeepStrictEqual(rejection, {
      error: { code: "OFFICIATING_INVALID_TRANSITION" },
    });
  }

  const stopped = await fixture();
  const abandoned = await start(stopped.id, false);
  const readSetup = async () =>
    (await call(homeCoach, `${abandoned.path}/setup`)) as TeamGameOfficiatingSetupState;
  let state = await readSetup();
  state = await abandoned.setup(referee, {
    command: "REQUEST_ABANDON",
    expectedRevision: state.revision,
    reason: "Venue became unplayable",
  });
  state = await abandoned.setup(homeCoach, {
    command: "PROPOSE_REVIEWER",
    expectedRevision: state.revision,
    reviewerUserId: replacement.userId,
  });
  await abandoned.setup(
    homeCoach,
    { command: "APPROVE_REVIEWER", expectedRevision: state.revision },
    409,
  );
  state = await abandoned.setup(awayCoach, {
    command: "APPROVE_REVIEWER",
    expectedRevision: state.revision,
  });
  await abandoned.setup(
    reviewer,
    {
      command: "CLOSE_ABANDON",
      expectedRevision: state.revision,
      reason: "Pitch flooded",
    },
    404,
  );
  await abandoned.setup(replacement, {
    command: "CLOSE_ABANDON",
    expectedRevision: state.revision,
    reason: "Pitch flooded",
  });
  await completeFinishedTeamGames(db);
  assert.equal(
    (await db.teamGame.findUniqueOrThrow({ where: { id: stopped.id } })).status,
    "ABANDONED",
  );
  assert.equal(await db.teamGameOfficialResult.count({ where: { gameId: stopped.id } }), 0);
  const retained = officiatingStateSchema.parse(await call(referee, abandoned.path));
  assert.equal(retained.abandoned, true);
  assert.equal(retained.phase, "FIRST_HALF");
  assert.equal(retained.clockRunning, false);
  await call(
    referee,
    `${abandoned.path}/period`,
    {
      command: "END_FIRST_PERIOD",
      expectedRevision: retained.revision,
    },
    409,
  );

  const oneSheetGame = await fixture();
  const oneSheet = await start(oneSheetGame.id, false, 1);
  const oneSheetGoal = await oneSheet.command(referee, "events", {
    kind: "GOAL",
    side: "AWAY",
    playerUserId: null,
    expectedRevision: oneSheet.board.revision,
    commandKey: "one-sheet-away-team-goal",
  });
  assert.equal(oneSheetGoal.score.away, 1);
});
