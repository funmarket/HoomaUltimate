import { arenaOwnVoteSchema, type ArenaOwnVote, type ArenaSide } from "@hooma/contracts/arena-vote";
import { ArenaChallengeError } from "../domain/arena-challenge-error.js";
import type { ArenaVoteRepository, ArenaVotingRecord } from "./arena-vote.repository.js";

const CLOSED = "Voting is closed.";

const refused = (message: string) => new ArenaChallengeError(409, "ARENA_VOTE_REFUSED", message);

/** HOOMA members decide a live challenge: one vote each, changeable until it closes. */
export class ArenaVoteService {
  constructor(
    private readonly repository: ArenaVoteRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getOwn(userId: string, challengeId: string): Promise<ArenaOwnVote> {
    const record = await this.watchable(challengeId);
    const choice = await this.repository.findVote(challengeId, userId);
    return arenaOwnVoteSchema.parse({
      choice: choice && (choice === record.challengerUserId ? "CHALLENGER" : "CHALLENGED"),
      refusal: await this.refusal(userId, record),
    });
  }

  async vote(userId: string, challengeId: string, side: ArenaSide): Promise<ArenaOwnVote> {
    const record = await this.watchable(challengeId);
    const refusal = await this.refusal(userId, record);
    if (refusal) throw refused(refusal);
    const choice = side === "CHALLENGER" ? record.challengerUserId : record.challengedUserId;
    if (!(await this.repository.saveVote(challengeId, userId, choice, this.now()))) {
      throw refused(CLOSED);
    }
    return this.getOwn(userId, challengeId);
  }

  private async watchable(challengeId: string): Promise<ArenaVotingRecord> {
    const record = await this.repository.findVoting(challengeId);
    if (!record || record.visibility !== "PUBLIC") {
      throw new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Challenge not found");
    }
    return record;
  }

  private async refusal(userId: string, record: ArenaVotingRecord): Promise<string | null> {
    if (!record.voteClosesAt) return "Voting opens when both athletes are live.";
    if (record.status !== "ACCEPTED" || record.voteClosesAt <= this.now()) return CLOSED;
    if (userId === record.challengerUserId || userId === record.challengedUserId) {
      return "Athletes can't vote on their own challenge.";
    }
    // Accounts made to tip one vote are newer than the challenge they would tip.
    const joined = await this.repository.readAccountCreatedAt(userId);
    if (!joined || !record.respondedAt || joined >= record.respondedAt) {
      return "Only accounts made before this challenge was accepted can vote.";
    }
    return null;
  }
}
