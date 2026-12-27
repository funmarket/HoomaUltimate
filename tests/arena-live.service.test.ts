import assert from "node:assert/strict";
import test from "node:test";
import { ArenaLiveService } from "../apps/api/src/modules/arena/application/arena-live.service.ts";
import type {
  ArenaLiveChallengeRecord,
  ArenaLiveRepository,
} from "../apps/api/src/modules/arena/application/arena-live.repository.ts";

const NOW = new Date("2027-01-01T12:00:00.000Z");
const LINK = "https://youtu.be/dQw4w9WgXcQ";

function setup(
  change: Partial<ArenaLiveChallengeRecord> = {},
  births: Record<string, string> = {},
  hidden: string[] = [],
) {
  const record: ArenaLiveChallengeRecord = {
    id: "c1",
    ruleSet: "PUSH_UPS_60_SECONDS_V1",
    amount: null,
    status: "ACCEPTED",
    visibility: "PUBLIC",
    challengerUserId: "a",
    challengedUserId: "b",
    challengerNickname: null,
    challengedNickname: "Fast",
    streams: [],
    voteClosesAt: null,
    voteSettledAt: null,
    crowdWinnerUserId: null,
    votes: { challenger: 0, challenged: 0 },
    ...change,
  };
  const others = (userId: string) => record.streams.filter((one) => one.userId !== userId);
  const repository: ArenaLiveRepository = {
    findChallenge: async (id) => (id === record.id ? record : null),
    listLive: async () => [],
    readBirthDate: async (userId) => (births[userId] ? new Date(births[userId]) : null),
    saveStream: async (_id, stream) => {
      record.streams = [...others(stream.userId), stream];
    },
    deleteStream: async (_id, userId) => {
      record.streams = others(userId);
    },
  };
  const identity = {
    findUserIdByUsername: async () => null,
    readAuthorizedParticipants: async () => [],
    readPublicAthletesByUsername: async () => [],
    findUserIdsByName: async () => [],
    readPublicAthletes: async (ids: readonly string[]) =>
      ids
        .filter((id) => !hidden.includes(id))
        .map((id) => ({ userId: id, username: `u_${id}`, displayName: id, photoUrl: null })),
  };
  return { record, service: new ArenaLiveService(repository, identity, () => NOW) };
}

const refused = (status: number, code: string) => (error: unknown) => {
  assert.deepEqual(
    { status: (error as { status: number }).status, code: (error as { code: string }).code },
    { status, code },
  );
  return true;
};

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
  const { service, record } = setup({
    streams: [
      {
        userId: "a",
        provider: "YOUTUBE",
        ref: "dQw4w9WgXcQ",
        liveAt: new Date(0),
        finishedAt: null,
      },
    ],
  });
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
    await assert.rejects(attempt, refused(404, "ARENA_CHALLENGE_NOT_FOUND"));
  }
});

test("a bad link, a missing link and a child's account are refused", async () => {
  await assert.rejects(
    () => setup().service.setStream("a", "c1", "https://vimeo.com/1"),
    refused(400, "ARENA_STREAM_LINK_INVALID"),
  );
  await assert.rejects(
    () => setup().service.goLive("a", "c1"),
    refused(409, "ARENA_LIVE_UNAVAILABLE"),
  );
  await assert.rejects(
    () => setup({}, { a: "2012-01-01" }).service.setStream("a", "c1", LINK),
    refused(409, "ARENA_LIVE_UNAVAILABLE"),
  );
});

test("a challenge that is private or not accepted cannot go live", async () => {
  for (const change of [{ visibility: "PRIVATE" }, { status: "PENDING" }] as const) {
    await assert.rejects(
      () => setup(change).service.setStream("a", "c1", LINK),
      refused(409, "ARENA_LIVE_UNAVAILABLE"),
    );
    await assert.rejects(
      () => setup(change).service.getPublic("c1"),
      refused(404, "ARENA_CHALLENGE_NOT_FOUND"),
    );
  }
});

test("the public page never names an athlete Identity hides", async () => {
  await assert.rejects(
    () => setup({}, {}, ["b"]).service.getPublic("c1"),
    refused(404, "ARENA_CHALLENGE_NOT_FOUND"),
  );
});

test("once voting runs an athlete can change the address or finish, never drop out", async () => {
  const stream = (userId: string) =>
    ({ userId, provider: "YOUTUBE", ref: "dQw4w9WgXcQ", liveAt: NOW, finishedAt: null }) as const;
  const { service, record } = setup({
    streams: [stream("a"), stream("b")],
    voteClosesAt: new Date(NOW.getTime() + 60_000),
    votes: { challenger: 3, challenged: 1 },
  });
  await assert.rejects(service.removeStream("a", "c1"), /Tap Finished instead/);
  await service.setStream("a", "c1", "https://twitch.tv/some_name");
  assert.equal(record.streams.find((one) => one.userId === "a")?.liveAt, NOW);
  assert.equal((await service.finish("b", "c1")).stream?.finishedAt, NOW.toISOString());
  assert.equal((await service.getPublic("c1")).vote?.winner, null, "still open");
  record.voteClosesAt = NOW;
  assert.deepEqual((await service.getPublic("c1")).vote, {
    challenger: 3,
    challenged: 1,
    closesAt: NOW.toISOString(),
    open: false,
    winner: "CHALLENGER",
  });
});
