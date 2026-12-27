import assert from "node:assert/strict";
import test from "node:test";
import { ArenaLiveService } from "../apps/api/src/modules/arena/application/arena-live.service.ts";
import type {
  ArenaLiveChallengeRecord,
  ArenaLiveRepository,
} from "../apps/api/src/modules/arena/application/arena-live.repository.ts";

const NOW = new Date("2027-01-01T12:00:00.000Z");
const LINK = "https://youtu.be/dQw4w9WgXcQ";
const stream = (userId: string) =>
  ({ userId, provider: "YOUTUBE", ref: "dQw4w9WgXcQ", liveAt: NOW, finishedAt: null }) as const;

function setup(
  change: Partial<ArenaLiveChallengeRecord> = {},
  { young = false, unlisted = [] as string[] } = {},
) {
  const record: ArenaLiveChallengeRecord = {
    id: "c1",
    ruleSet: "PUSH_UPS_60_SECONDS_V1",
    amount: null,
    status: "ACCEPTED",
    visibility: "PUBLIC",
    decidedBy: "CROWD",
    startsAt: NOW,
    challengerUserId: "a",
    challengedUserId: "b",
    challengerNickname: null,
    challengedNickname: "Fast",
    streams: [],
    hiddenUserIds: [],
    voteClosesAt: null,
    voteCount: 0,
    tally: null,
    resolution: null,
    winnerUserId: null,
    ...change,
  };
  const others = (userId: string) => record.streams.filter((one) => one.userId !== userId);
  const repository: ArenaLiveRepository = {
    findChallenge: async (id) => (id === record.id ? record : null),
    listLive: async () => [],
    saveStream: async (_id, saved) => {
      record.streams = [...others(saved.userId), saved];
      return true;
    },
    deleteStream: async (_id, userId) => {
      if (record.voteClosesAt) return false;
      record.streams = others(userId);
      return true;
    },
    reportStream: async () => undefined,
  };
  const identity = {
    findUserIdByUsername: async () => null,
    readAuthorizedParticipants: async () => [],
    readPublicAthletesByUsername: async () => [],
    findUserIdsByName: async () => [],
    readPublicAthletes: async (ids: readonly string[]) =>
      ids
        .filter((id) => !unlisted.includes(id))
        .map((id) => ({ userId: id, username: `u_${id}`, displayName: id, photoUrl: null })),
  };
  const ages = { someoneIsUnder18: async () => young };
  return { record, service: new ArenaLiveService(repository, identity, ages, () => NOW) };
}

const refused = (status: number, code: string) => (error: unknown) => {
  const found = error as { status: number; code: string };
  assert.deepEqual([found.status, found.code], [status, code]);
  return true;
};
const unavailable = refused(409, "ARENA_LIVE_UNAVAILABLE");
const missing = refused(404, "ARENA_CHALLENGE_NOT_FOUND");

test("a link stays private until its athlete says they are live", async () => {
  const { service } = setup();
  await service.setStream("a", "c1", LINK);
  assert.deepEqual((await service.getPublic("c1")).streams, []);
  assert.equal((await service.getOwn("a", "c1")).stream?.liveAt, null);
  assert.equal((await service.getOwn("b", "c1")).stream, null);

  await service.goLive("a", "c1");
  assert.deepEqual((await service.getPublic("c1")).streams, [
    { role: "CHALLENGER", provider: "YOUTUBE", ref: "dQw4w9WgXcQ", liveAt: NOW.toISOString() },
  ]);
});

test("a repeated tap changes nothing, and a new link must be confirmed again", async () => {
  const { service, record } = setup({ streams: [{ ...stream("a"), liveAt: new Date(0) }] });
  await service.goLive("a", "c1");
  await service.setStream("a", "c1", LINK);
  assert.equal(record.streams[0]?.liveAt?.getTime(), 0);
  await service.setStream("a", "c1", "https://twitch.tv/some_name");
  assert.equal(record.streams[0]?.liveAt, null);
  await service.removeStream("a", "c1");
  assert.equal((await service.getOwn("a", "c1")).stream, null);
});

test("only the two athletes can touch a challenge's streams", async () => {
  const { service } = setup();
  for (const attempt of [
    () => service.setStream("x", "c1", LINK),
    () => service.goLive("x", "c1"),
    () => service.getOwn("x", "c1"),
    () => service.removeStream("x", "c1"),
  ]) {
    await assert.rejects(attempt, missing);
  }
});

test("a bad link, a missing link and an athlete under 18 are refused", async () => {
  await assert.rejects(
    () => setup().service.setStream("a", "c1", "https://vimeo.com/1"),
    refused(400, "ARENA_STREAM_LINK_INVALID"),
  );
  await assert.rejects(() => setup().service.goLive("a", "c1"), unavailable);
  await assert.rejects(
    () => setup({}, { young: true }).service.setStream("a", "c1", LINK),
    unavailable,
  );
});

test("only an accepted public challenge the crowd decides can go live or be watched", async () => {
  for (const change of [
    { visibility: "PRIVATE" },
    { status: "PENDING" },
    { decidedBy: "ATHLETES" },
  ] as const) {
    await assert.rejects(() => setup(change).service.setStream("a", "c1", LINK), unavailable);
    await assert.rejects(() => setup(change).service.getPublic("c1"), missing);
  }
});

test("the public page never names an athlete Identity hides", async () => {
  await assert.rejects(() => setup({}, { unlisted: ["b"] }).service.getPublic("c1"), missing);
});

test("once voting runs an athlete can change the address or finish, never drop out", async () => {
  const { service, record } = setup({
    streams: [stream("a"), stream("b")],
    voteClosesAt: new Date(NOW.getTime() + 60_000),
    voteCount: 4,
  });
  await assert.rejects(service.removeStream("a", "c1"), /Tap Finished instead/);
  await service.setStream("a", "c1", "https://twitch.tv/some_name");
  assert.equal(record.streams.find((one) => one.userId === "a")?.liveAt, NOW);
  assert.equal((await service.finish("b", "c1")).stream?.finishedAt, NOW.toISOString());
});

test("nobody is told how the vote stands until the count is written", async () => {
  const { service, record } = setup({
    streams: [stream("a"), stream("b")],
    voteClosesAt: NOW,
    voteCount: 4,
  });
  const vote = { total: 4, closesAt: NOW.toISOString(), open: false };
  const { vote: counting, winner } = await service.getPublic("c1");
  assert.deepEqual([counting, winner], [{ ...vote, tally: null }, null]);
  Object.assign(record, {
    status: "COMPLETED",
    resolution: "CROWD_VOTE",
    winnerUserId: "a",
    tally: { challenger: 3, challenged: 1 },
  });
  assert.partialDeepStrictEqual(await service.getPublic("c1"), {
    vote: { ...vote, tally: { challenger: 3, challenged: 1 } },
    resolution: "CROWD_VOTE",
    winner: "CHALLENGER",
  });
});
