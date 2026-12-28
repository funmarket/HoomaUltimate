import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { endSilentArenaChallenges } from "../apps/worker/src/arena/arena-silence.js";
import { createArenaChallengeNotificationHandler } from "../apps/worker/src/notifications/arena-challenge-notification.js";
import { startArena, type Athlete } from "./helpers/arena-api.js";

/** Every challenge has an exact time: two days from now unless a test says otherwise. */
const later = new Date(Date.now() + 2 * 86_400_000).toISOString();

let arena: Awaited<ReturnType<typeof startArena>>;
let ana: Athlete;
let ben: Athlete;
before(async () => {
  arena = await startArena();
  [ana, ben] = await Promise.all([arena.athlete("ana"), arena.athlete("ben")]);
});
after(() => arena.close());

const challenges = "/v1/arena/challenges";
const soon = (hours = 24) => new Date(Date.now() + hours * 3_600_000).toISOString();
const act = (who: Athlete, id: string, action: string, body?: unknown) =>
  arena.read<ArenaChallenge>(who, `${challenges}/${id}/${action}`, "POST", body);
const status = async (who: Athlete, id: string, action: string, body?: unknown) =>
  (await arena.call(who, `${challenges}/${id}/${action}`, "POST", body)).status;
const see = (who: Athlete, id: string) => arena.read<ArenaChallenge>(who, `${challenges}/${id}`);
const score = (challengerScore: number, challengedScore: number) => ({
  challengerScore,
  challengedScore,
});
const passed = (id: string) =>
  arena.db.arenaChallenge.update({ where: { id }, data: { resultDueAt: new Date(0) } });
const noticesOf = async (id: string, type: string) =>
  (
    await arena.db.outboxEvent.findMany({
      where: { aggregateId: id, payload: { path: ["type"], equals: type } },
    })
  ).map(({ payload }) => (payload as { recipientUserId: string }).recipientUserId);

async function accepted(input: object = {}) {
  const { id } = await arena.read<ArenaChallenge>(ana, challenges, "POST", {
    username: ben.username,
    over16: true,
    ruleSet: "PULL_UPS_V1",
    amount: null,
    startsAt: later,
    place: null,
    ...input,
  });
  await act(ben, id, "accept", { visibility: "PUBLIC" });
  // A score is taken only once the start has come; a live one still waits for its time.
  if (!("decidedBy" in input))
    await arena.db.arenaChallenge.update({ where: { id }, data: { startsAt: new Date() } });
  return id;
}
/** A score Ben refused. */
async function refused(input: object = {}) {
  const id = await accepted(input);
  await act(ana, id, "results", score(9, 4));
  const { status: now } = await act(ben, id, "results/answer", { revision: 1, correct: false });
  assert.equal(now, "DISPUTED");
  return id;
}

test("one athlete writes the score and the other confirms exactly that one", async () => {
  const id = await accepted();
  assert.equal(await status(ana, id, "results", score(-1, 2)), 400);
  const waiting = await act(ana, id, "results", score(14, 17));
  assert.equal(waiting.status, "RESULT_PENDING");
  assert.ok(waiting.resultDueAt);
  assert.deepEqual(await noticesOf(id, "ARENA_RESULT_PROPOSED"), [ben.userId]);
  assert.equal(await status(ben, id, "results", score(1, 2)), 409, "Ben answers, not rewrites");
  assert.equal(await status(ana, id, "results/answer", { revision: 1, correct: true }), 409);

  const corrected = await act(ana, id, "results", score(17, 14));
  assert.equal(corrected.resultDueAt, waiting.resultDueAt, "a correction does not restart time");
  assert.equal(await status(ben, id, "results/answer", { revision: 1, correct: true }), 409);

  const both = await Promise.all([
    status(ben, id, "results/answer", { revision: 2, correct: true }),
    status(ben, id, "results/answer", { revision: 2, correct: false }),
  ]);
  assert.deepEqual(both.sort(), [200, 409], "answered once");
  const over = await see(ana, id);
  assert.ok(["COMPLETED", "DISPUTED"].includes(over.status));
});

test("a confirmed score names the winner by the challenge's own rule", async () => {
  const id = await accepted({ over16: true, ruleSet: "RUN_V1", amount: 1000 });
  await act(ana, id, "results", score(300, 280));
  const over = await act(ben, id, "results/answer", { revision: 1, correct: true });
  assert.partialDeepStrictEqual(over, {
    status: "COMPLETED",
    resolution: "MATCHED_REPORTS",
    winner: "CHALLENGED",
    resultDueAt: null,
    tally: null,
  });
  assert.equal(await status(ana, id, "results", score(200, 280)), 409, "over is over");

  const draw = await accepted({ over16: true, ruleSet: "DANCE_BATTLE_V1", amount: 2 });
  await act(ben, draw, "results", score(0, 0));
  const tie = await act(ana, draw, "results/answer", { revision: 1, correct: true });
  assert.deepEqual([tie.sport, tie.status, tie.winner], ["DANCE", "COMPLETED", null]);
});

test("no answer in a day is no result, and nobody's record changes", async () => {
  const decided = await accepted();
  await act(ana, decided, "results", score(9, 4));
  await act(ben, decided, "results/answer", { revision: 1, correct: true });
  const record = () => arena.read<object>(ana, `${challenges}/${decided}/rivalry`);
  const before = await record();
  const id = await accepted();
  await act(ana, id, "results", score(9, 4));
  await endSilentArenaChallenges(arena.db);
  assert.equal((await see(ana, id)).status, "RESULT_PENDING");
  await passed(id);
  await endSilentArenaChallenges(arena.db);
  assert.partialDeepStrictEqual(await see(ana, id), {
    status: "COMPLETED",
    resolution: "NO_RESULT",
    winner: null,
  });
  assert.deepEqual(await record(), before);
  assert.deepEqual(
    (await noticesOf(id, "ARENA_NO_RESULT")).sort(),
    [ana.userId, ben.userId].sort(),
  );
  assert.equal(await status(ben, id, "results/answer", { revision: 1, correct: true }), 409);

  // The Worker can write the new notice into both inboxes.
  const event = await arena.db.outboxEvent.findFirstOrThrow({
    where: { aggregateId: id, payload: { path: ["type"], equals: "ARENA_NO_RESULT" } },
  });
  await createArenaChallengeNotificationHandler(arena.db)(event as never);
  assert.equal(
    await arena.db.userNotification.count({ where: { contextId: id, type: "ARENA_NO_RESULT" } }),
    1,
  );
});

test("a refused score is settled live only when both agree to the time", async () => {
  const id = await refused({ place: "The gym" });
  assert.equal(await status(ana, id, "settle", { startsAt: soon(-1) }), 400);
  const first = soon(5);
  const proposed = await act(ana, id, "settle", { startsAt: first });
  assert.deepEqual(proposed.settle, { startsAt: first, proposedByRole: "CHALLENGER" });
  assert.deepEqual(await noticesOf(id, "ARENA_SETTLE_PROPOSED"), [ben.userId]);
  assert.equal(await status(ana, id, "settle/accept", { startsAt: first }), 409, "not your own");

  const other = soon(6);
  await act(ben, id, "settle", { startsAt: other });
  assert.equal(await status(ana, id, "settle/accept", { startsAt: first }), 409, "changed since");
  const on = await act(ana, id, "settle/accept", { startsAt: other });
  assert.partialDeepStrictEqual(on, {
    status: "ACCEPTED",
    decidedBy: "CROWD",
    visibility: "PUBLIC",
    startsAt: other,
    place: null,
    settle: null,
    resultDueAt: null,
  });
  assert.equal(await status(ana, id, "results", score(9, 4)), 409, "the crowd decides now");
});

test("leaving it, or saying nothing, ends a refused score without a result", async () => {
  const left = await refused();
  const over = await act(ben, left, "settle/leave");
  assert.deepEqual([over.status, over.resolution], ["COMPLETED", "NO_RESULT"]);
  const silent = await refused();
  await act(ana, silent, "settle", { startsAt: soon() });
  await passed(silent);
  await endSilentArenaChallenges(arena.db);
  assert.equal((await see(ben, silent)).resolution, "NO_RESULT");
});

test("an athlete known to be under 18 never goes live: a refused score is no result", async () => {
  const kid = await arena.athlete("kid");
  await arena.db.arenaAthletePassport.create({
    data: { userId: kid.userId, birthDate: new Date(Date.now() - 17 * 365 * 86_400_000) },
  });
  const send = (more: object) =>
    arena.call(ana, challenges, "POST", {
      username: kid.username,
      over16: true,
      ruleSet: "PULL_UPS_V1",
      amount: null,
      startsAt: later,
      place: null,
      ...more,
    });
  const live = await send({ decidedBy: "CROWD", visibility: "PUBLIC", startsAt: soon() });
  assert.equal(live.status, 201, "never says anything about the other athlete's age");
  const liveId = ((await live.json()) as ArenaChallenge).id;
  assert.equal(await status(kid, liveId, "accept", { visibility: "PUBLIC" }), 409);

  const { id } = (await (await send({})).json()) as ArenaChallenge;
  await act(kid, id, "accept");
  await arena.db.arenaChallenge.update({ where: { id }, data: { startsAt: new Date() } });
  await act(ana, id, "results", score(3, 2));
  const over = await act(kid, id, "results/answer", { revision: 1, correct: false });
  assert.deepEqual([over.status, over.resolution], ["COMPLETED", "NO_RESULT"]);
});

test("strangers and athletes who left change nothing, and admins no longer decide", async () => {
  const eve = await arena.athlete("eve");
  const id = await accepted();
  assert.equal(await status(eve, id, "results", score(1, 0)), 404);
  await act(ana, id, "results", score(1, 0));
  assert.equal(await status(eve, id, "results/answer", { revision: 1, correct: true }), 404);
  await arena.call(ben, "/v1/arena/enrollment", "DELETE");
  assert.equal(await status(ben, id, "results/answer", { revision: 1, correct: true }), 409);
  assert.equal((await arena.call(eve, "/v1/admin/arena/disputes")).status, 404);
});
