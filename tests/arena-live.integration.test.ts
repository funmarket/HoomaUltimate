import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import type { ArenaChallenge, ArenaPublicChallengePage } from "@hooma/contracts/arena";
import type { ArenaLiveChallenge, ArenaLiveList } from "@hooma/contracts/arena-live";
import { settleClosedArenaVotes } from "../apps/worker/src/arena/arena-live-vote.js";
import { removeExpiredArenaChallenges } from "../apps/worker/src/arena/arena-expired.js";
import { settleArenaNoShows } from "../apps/worker/src/arena/arena-no-show.js";
import { createArenaLiveNotificationHandler } from "../apps/worker/src/notifications/arena-live-notification.js";
import { startArena, type Athlete } from "./helpers/arena-api.js";

let arena: Awaited<ReturnType<typeof startArena>>;
let ana: Athlete;
let ben: Athlete;
let member: Athlete;
let fans: Athlete[];
before(async () => {
  arena = await startArena();
  [ana, ben, member] = await Promise.all(["ana", "ben", "member"].map((n) => arena.athlete(n)));
  fans = await Promise.all(["f1", "f2", "f3", "f4"].map((name) => arena.athlete(name, [])));
});
after(() => arena.close());

const path = "/v1/arena/challenges";
const youtube = { link: "https://youtu.be/dQw4w9WgXcQ" };
const twitch = { link: "https://www.twitch.tv/some_channel" };
const inMinutes = (count: number) => new Date(Date.now() + count * 60_000);
const status = async (who: Athlete | null, route: string, method = "POST", body?: unknown) =>
  (await arena.call(who, `${path}/${route}`, method, body)).status;
const see = (id: string) => arena.read<ArenaChallenge>(ana, `${path}/${id}`);
const watch = (id: string) =>
  arena.read<ArenaLiveChallenge>(null, `/public/v1/arena/challenges/${id}/live`);
const starts = (id: string, startsAt: Date) =>
  arena.db.arenaChallenge.update({ where: { id }, data: { startsAt } });

const invitation = (more: object = {}) => ({
  username: ben.username,
  over16: true,
  ruleSet: "DANCE_BATTLE_V1",
  amount: 3,
  decidedBy: "CROWD",
  visibility: "PUBLIC",
  startsAt: inMinutes(10).toISOString(),
  place: "A private courtyard",
  ...more,
});
async function agreed() {
  const { id } = await arena.read<ArenaChallenge>(ana, path, "POST", invitation());
  // Accepting a live challenge always shows it, whatever an older app sends.
  const on = await arena.read<ArenaChallenge>(ben, `${path}/${id}/accept`, "POST", {
    visibility: "PRIVATE",
  });
  assert.deepEqual([on.status, on.visibility, on.decidedBy], ["ACCEPTED", "PUBLIC", "CROWD"]);
  return id;
}
async function goLive(who: Athlete, id: string, link = youtube) {
  assert.equal(await status(who, `${id}/stream`, "PUT", link), 200);
  assert.equal(await status(who, `${id}/stream/live`), 200);
}
async function bothLive() {
  const id = await agreed();
  await goLive(ana, id);
  await goLive(ben, id, twitch);
  return id;
}
const vote = (who: Athlete, id: string, choice: string) =>
  status(who, `${id}/vote`, "PUT", { choice });
async function closeVote(id: string) {
  await arena.db.arenaChallenge.update({ where: { id }, data: { voteClosesAt: new Date() } });
  await settleClosedArenaVotes(arena.db);
}

test("a live challenge needs a time and everyone's eyes", async () => {
  for (const more of [{ startsAt: null }, { visibility: "PRIVATE" }]) {
    const sent = await arena.call(ana, path, "POST", invitation(more));
    assert.equal(sent.status, 400);
  }
  const id = await agreed();
  assert.equal(await status(ana, `${id}/make-private`), 409);
  assert.equal(
    await status(ana, `${id}/results`, "POST", { challengerScore: 1, challengedScore: 0 }),
    409,
  );
  const { items } = await arena.read<ArenaPublicChallengePage>(
    null,
    "/public/v1/arena/challenges?state=ACCEPTED&ruleSet=DANCE_BATTLE_V1",
  );
  const card = items.find((item) => item.id === id);
  assert.ok(card?.startsAt, "everyone may come and watch, so the time is public");
  assert.ok(!JSON.stringify(card).includes("courtyard"), "the place never is");
});

test("both go live, members vote unseen, and the count is revealed when it closes", async () => {
  const id = await agreed();
  const stream = `${id}/stream`;
  assert.equal(await status(null, stream, "PUT", youtube), 401);
  assert.equal(await status(member, stream, "PUT", youtube), 404);
  assert.equal(await status(ana, stream, "PUT", { link: "https://vimeo.com/1" }), 400);
  await goLive(ana, id);
  assert.equal((await see(id)).viewerStream, "LIVE");
  assert.equal(await vote(fans[0]!, id, "CHALLENGER"), 409, "opens when both are live");
  await goLive(ben, id, twitch);

  const seen = await arena.call(null, `/public/v1/arena/challenges/${id}/live`);
  assert.equal(seen.headers.get("cache-control"), "no-store");
  const body = await seen.text();
  assert.ok(!body.includes("courtyard"));
  assert.deepEqual(
    (JSON.parse(body) as ArenaLiveChallenge).streams.map(({ role, ref }) => [role, ref]),
    [
      ["CHALLENGER", "dQw4w9WgXcQ"],
      ["CHALLENGED", "some_channel"],
    ],
  );
  const listed = async () =>
    (await arena.read<ArenaLiveList>(null, "/public/v1/arena/live")).items.some(
      (item) => item.id === id,
    );
  assert.ok(await listed(), "anyone can find it while it is live");

  assert.equal(await status(ben, stream, "DELETE"), 409, "voting has started");
  assert.equal(await vote(ana, id, "CHALLENGER"), 409, "never your own");
  for (const fan of fans) assert.equal(await vote(fan, id, "CHALLENGER"), 200);
  assert.equal(await vote(fans[3]!, id, "CHALLENGED"), 200, "changed their mind");
  for (const view of [await watch(id), await see(id)]) {
    assert.equal("vote" in view ? view.vote?.tally : view.tally, null);
    assert.equal(view.winner, null);
  }
  assert.equal((await watch(id)).vote?.total, 4);

  for (const who of [ana, ben]) assert.equal(await status(who, `${stream}/finished`), 200);
  assert.ok(!(await listed()), "finished is no longer live");
  await closeVote(id);
  assert.equal(await vote(fans[0]!, id, "CHALLENGED"), 409);
  const over = { resolution: "CROWD_VOTE", winner: "CHALLENGER" };
  const tally = { challenger: 3, challenged: 1 };
  assert.partialDeepStrictEqual(await watch(id), { ...over, vote: { open: false, tally } });
  assert.partialDeepStrictEqual(await see(id), { ...over, status: "COMPLETED", tally });
  assert.equal(await status(ana, `${id}/make-private`), 200, "once decided it may be hidden");
  assert.equal(
    (await arena.call(null, `/public/v1/arena/challenges/${id}/live`)).status,
    404,
    "private takes the page down",
  );
});

test("members of the sport are told once that somebody is live", async () => {
  const dancer = await arena.athlete("dancer", ["DANCE"]);
  const id = await agreed();
  await goLive(ana, id);
  const event = await arena.db.outboxEvent.findFirstOrThrow({
    where: { aggregateId: id, topic: "arena.live.notification.requested" },
  });
  const announce = createArenaLiveNotificationHandler(arena.db);
  await announce(event as never);
  await announce(event as never);
  const told = await arena.db.userNotification.findMany({
    where: { contextId: id, type: "ARENA_CHALLENGE_LIVE" },
    select: { recipientUserId: true },
  });
  const ids = told.map((row) => row.recipientUserId);
  assert.equal(ids.filter((one) => one === dancer.userId).length, 1);
  assert.ok(!ids.includes(member.userId) && !ids.includes(fans[0]!.userId));
});

test("level votes are a tie, and fewer than three are no result", async () => {
  const tie = await bothLive();
  for (const [index, fan] of fans.entries()) {
    await vote(fan, tie, index % 2 ? "CHALLENGER" : "CHALLENGED");
  }
  await closeVote(tie);
  assert.partialDeepStrictEqual(await see(tie), {
    status: "COMPLETED",
    resolution: "CROWD_VOTE",
    winner: null,
    tally: { challenger: 2, challenged: 2 },
  });
  const quiet = await bothLive();
  await vote(fans[0]!, quiet, "CHALLENGER");
  await closeVote(quiet);
  assert.partialDeepStrictEqual(await see(quiet), {
    status: "COMPLETED",
    resolution: "NO_RESULT",
    winner: null,
  });
});

test("going live opens half an hour before the time and closes half an hour after it", async () => {
  const id = await agreed();
  assert.equal(await status(ana, `${id}/stream`, "PUT", youtube), 200, "the link may be ready");
  await starts(id, inMinutes(45));
  assert.equal(await status(ana, `${id}/stream/live`), 409, "too early");
  await starts(id, inMinutes(-31));
  assert.equal(await status(ana, `${id}/stream/live`), 409, "too late");
  await starts(id, inMinutes(-29));
  assert.equal(await status(ana, `${id}/stream/live`), 200);
});

test("who does not go live in time loses, and when nobody does it is removed", async () => {
  const [one, none, on] = [await agreed(), await agreed(), await bothLive()];
  await goLive(ben, one);
  await settleArenaNoShows(arena.db);
  assert.equal((await see(one)).status, "ACCEPTED", "the other still has time");
  for (const id of [one, none, on]) await starts(id, inMinutes(-31));
  await settleArenaNoShows(arena.db);
  assert.partialDeepStrictEqual(await see(one), {
    status: "COMPLETED",
    resolution: "NO_SHOW",
    winner: "CHALLENGED",
  });
  // Nobody came, so it never happened: the worker's clean-up removes it.
  await removeExpiredArenaChallenges(arena.db);
  assert.equal(await status(ana, none, "GET"), 404);
  assert.equal((await see(on)).status, "ACCEPTED", "both came, the vote decides");
  assert.equal(await status(ana, `${one}/stream/live`), 409);
});

test("three members' reports hide a video, and the vote goes on", async () => {
  const id = await agreed();
  await goLive(ana, id);
  const report = (who: Athlete, role = "CHALLENGER") =>
    status(who, `${id}/stream/report`, "POST", { role });
  assert.equal(await report(ben), 409, "never by the other athlete");
  assert.equal(await report(fans[0]!, "CHALLENGED"), 409, "nothing to report yet");
  // Both in one video.
  await goLive(ben, id);
  for (const fan of [fans[0]!, fans[0]!, fans[1]!]) assert.equal(await report(fan), 200);
  assert.equal((await watch(id)).streams.length, 2, "two members are not three");
  assert.equal(await report(fans[2]!), 200);
  const view = await watch(id);
  assert.deepEqual([view.streams, view.hiddenStreams], [[], ["CHALLENGER", "CHALLENGED"]]);
  assert.equal(view.vote?.open, true);
  const { items } = await arena.read<ArenaLiveList>(null, "/public/v1/arena/live");
  assert.ok(!items.some((item) => item.id === id), "hidden from LIVE too");
});
