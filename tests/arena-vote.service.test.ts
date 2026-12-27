import assert from "node:assert/strict";
import test from "node:test";
import { crowdVerdict } from "@hooma/contracts/arena-vote";
import { ArenaVoteService } from "../apps/api/src/modules/arena/application/arena-vote.service.ts";
import type { ArenaVoteRepository } from "../apps/api/src/modules/arena/application/arena-vote.repository.ts";
import { voteClosesAt } from "../apps/api/src/modules/arena/domain/arena-vote-window.ts";

const NOW = new Date("2027-01-01T12:00:00.000Z");
const minutes = (count: number) => new Date(NOW.getTime() + count * 60_000);

test("voting opens when both are live and closes after they finish, or three hours on", () => {
  const live = (liveAt: Date, finishedAt: Date | null = null) => ({ liveAt, finishedAt });
  assert.equal(voteClosesAt([live(NOW)]), null);
  assert.deepEqual(voteClosesAt([live(NOW), live(minutes(5))]), minutes(185));
  assert.deepEqual(voteClosesAt([live(NOW, minutes(20)), live(minutes(5))]), minutes(50));
  assert.deepEqual(
    voteClosesAt([live(NOW, minutes(20)), live(minutes(5), minutes(25))]),
    minutes(35),
  );
});

test("three votes decide, level votes are a tie, and fewer say nothing", () => {
  assert.equal(crowdVerdict(2, 0), null);
  assert.equal(crowdVerdict(1, 1), null);
  assert.equal(crowdVerdict(2, 2), "TIE");
  assert.equal(crowdVerdict(2, 1), "CHALLENGER");
  assert.equal(crowdVerdict(1, 4), "CHALLENGED");
});

function setup(change: { closesAt?: Date | null; visibility?: "PUBLIC" | "PRIVATE" } = {}) {
  const votes = new Map<string, string>();
  const repository: ArenaVoteRepository = {
    findVoting: async (id) =>
      id === "c1"
        ? {
            status: "ACCEPTED",
            visibility: change.visibility ?? "PUBLIC",
            challengerUserId: "a",
            challengedUserId: "b",
            respondedAt: minutes(-60),
            voteClosesAt: change.closesAt === undefined ? minutes(30) : change.closesAt,
          }
        : null,
    readAccountCreatedAt: async (userId) => (userId === "new" ? minutes(-10) : minutes(-600)),
    findVote: async (_id, userId) => votes.get(userId) ?? null,
    saveVote: async (_id, userId, choice) => {
      votes.set(userId, choice);
      return true;
    },
  };
  return { votes, service: new ArenaVoteService(repository, () => NOW) };
}

test("a member votes once and may change it until voting closes", async () => {
  const { service, votes } = setup();
  await service.vote("fan", "c1", "CHALLENGER");
  assert.deepEqual(await service.vote("fan", "c1", "CHALLENGED"), {
    choice: "CHALLENGED",
    refusal: null,
  });
  assert.deepEqual([...votes], [["fan", "b"]]);
});

test("athletes, newer accounts and a closed or private challenge cannot be voted on", async () => {
  const refuses = async (userId: string, change: Parameters<typeof setup>[0], reason: RegExp) => {
    const { service, votes } = setup(change);
    await assert.rejects(service.vote(userId, "c1", "CHALLENGER"), reason);
    assert.equal(votes.size, 0);
  };
  await refuses("a", {}, /own challenge/);
  await refuses("new", {}, /before this challenge was accepted/);
  await refuses("fan", { closesAt: minutes(-1) }, /closed/);
  await refuses("fan", { closesAt: null }, /both athletes are live/);
  await refuses("fan", { visibility: "PRIVATE" }, /not found/);
});
