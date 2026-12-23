import {
  arenaChallengePageSchema,
  arenaChallengeSchema,
  arenaRivalrySummarySchema,
  type ArenaChallenge,
  type ArenaChallengePage,
  type ArenaChallengeStatus,
  type ArenaResultProposalRespond,
} from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import { ArenaChallengeError } from "../domain/arena-challenge-error.js";
import type {
  ArenaChallengeRecord,
  ArenaChallengeRepository,
} from "./arena-challenge.repository.js";

const PENDING_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const publicStatus: Record<ArenaChallengeStatus, string> = {
  PENDING: "Awaiting acceptance",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
  RESULT_PENDING: "Result needs confirmation",
  COMPLETED: "Confirmed result",
  DISPUTED: "Disputed — no winner recorded",
};

export class ArenaChallengeService {
  constructor(
    private readonly repository: ArenaChallengeRepository,
    private readonly identity: ArenaChallengeIdentityReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async serialize(record: ArenaChallengeRecord, viewerId: string): Promise<ArenaChallenge> {
    const identities = await this.identity.readAuthorizedParticipants([
      record.challengerUserId,
      record.challengedUserId,
    ]);
    const byId = new Map(identities.map((item) => [item.userId, item]));
    const challenger = byId.get(record.challengerUserId);
    const challenged = byId.get(record.challengedUserId);
    if (!challenger || !challenged) {
      throw new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Challenge not found");
    }
    return arenaChallengeSchema.parse({
      id: record.id,
      sport: record.sport,
      ruleSet: record.ruleSet,
      status: record.status,
      viewerRole: viewerId === record.challengerUserId ? "CHALLENGER" : "CHALLENGED",
      challenger: {
        username: challenger.username,
        displayName: challenger.displayName,
        photoUrl: challenger.photoUrl,
        nickname: record.challengerNickname,
        enrolled: record.challengerEnrolled,
      },
      challenged: {
        username: challenged.username,
        displayName: challenged.displayName,
        photoUrl: challenged.photoUrl,
        nickname: record.challengedNickname,
        enrolled: record.challengedEnrolled,
      },
      resultProposals: record.resultProposals.map((proposal) => ({
        id: proposal.id,
        revision: proposal.revision,
        submittedByRole:
          proposal.submittedByUserId === record.challengerUserId ? "CHALLENGER" : "CHALLENGED",
        challengerRepetitions: proposal.challengerRepetitions,
        challengedRepetitions: proposal.challengedRepetitions,
        status: proposal.status,
        respondedByRole: proposal.respondedByUserId
          ? proposal.respondedByUserId === record.challengerUserId
            ? "CHALLENGER"
            : "CHALLENGED"
          : null,
        createdAt: proposal.createdAt.toISOString(),
        respondedAt: proposal.respondedAt?.toISOString() ?? null,
      })),
      createdAt: record.createdAt.toISOString(),
      expiresAt: record.expiresAt.toISOString(),
      respondedAt: record.respondedAt?.toISOString() ?? null,
      cancelledAt: record.cancelledAt?.toISOString() ?? null,
    });
  }

  async listMine(viewerId: string, cursor?: string): Promise<ArenaChallengePage> {
    const page = await this.repository.listForUser(viewerId, cursor, this.now());
    const items = await Promise.all(page.items.map((record) => this.serialize(record, viewerId)));
    return arenaChallengePageSchema.parse({ items, nextCursor: page.nextCursor });
  }

  async listHomeChallenges(viewerId: string, now: Date) {
    const records = await this.repository.listHomeChallenges(viewerId, now);
    return Promise.all(records.map((record) => this.serialize(record, viewerId)));
  }

  async getMine(viewerId: string, challengeId: string): Promise<ArenaChallenge> {
    const record = await this.repository.getForUser(challengeId, viewerId, this.now());
    if (!record)
      throw new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Challenge not found");
    return this.serialize(record, viewerId);
  }

  async getRivalry(viewerId: string, challengeId: string) {
    const challenge = await this.repository.getForUser(challengeId, viewerId, this.now());
    if (!challenge) {
      throw new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Challenge not found");
    }
    if (challenge.status !== "COMPLETED") {
      throw new ArenaChallengeError(
        409,
        "ARENA_RIVALRY_NOT_AVAILABLE",
        "Rivalry records are available after a confirmed result",
      );
    }
    const summary = await this.repository.getRivalrySummary(challengeId, viewerId);
    if (!summary || summary.meetings === 0) {
      throw new ArenaChallengeError(
        409,
        "ARENA_RIVALRY_NOT_AVAILABLE",
        "Confirmed result unavailable",
      );
    }
    return arenaRivalrySummarySchema.parse(summary);
  }

  async challenge(viewerId: string, username: string): Promise<ArenaChallenge> {
    const challengedId = await this.identity.findUserIdByUsername(username);
    if (!challengedId || challengedId === viewerId) {
      throw new ArenaChallengeError(
        404,
        "ARENA_OPPONENT_UNAVAILABLE",
        "Eligible opponent not found",
      );
    }
    const now = this.now();
    const record = await this.repository.createPending({
      challengerUserId: viewerId,
      challengedUserId: challengedId,
      sport: "GYM_FITNESS" as AthletesSport,
      now,
      expiresAt: new Date(now.getTime() + PENDING_TTL_MS),
    });
    if (!record) {
      throw new ArenaChallengeError(
        404,
        "ARENA_OPPONENT_UNAVAILABLE",
        "Eligible opponent unavailable",
      );
    }
    return this.serialize(record, viewerId);
  }

  async transition(viewerId: string, challengeId: string, action: "ACCEPT" | "DECLINE" | "CANCEL") {
    const record = await this.repository.transitionPending({
      challengeId,
      actorUserId: viewerId,
      action,
      now: this.now(),
    });
    if (!record)
      throw new ArenaChallengeError(
        409,
        "ARENA_CHALLENGE_STATE_CONFLICT",
        "Challenge action is unavailable",
      );
    return this.serialize(record, viewerId);
  }

  async submitResult(
    viewerId: string,
    challengeId: string,
    scores: { challengerRepetitions: number; challengedRepetitions: number },
  ) {
    const record = await this.repository.submitResult({
      challengeId,
      actorUserId: viewerId,
      ...scores,
      now: this.now(),
    });
    if (!record)
      throw new ArenaChallengeError(
        409,
        "ARENA_RESULT_ACTION_UNAVAILABLE",
        "Result proposal is unavailable",
      );
    return this.serialize(record, viewerId);
  }

  async respondToResult(
    viewerId: string,
    challengeId: string,
    response: ArenaResultProposalRespond,
  ) {
    const record = await this.repository.respondToResult({
      challengeId,
      actorUserId: viewerId,
      ...response,
      now: this.now(),
    });
    if (!record)
      throw new ArenaChallengeError(
        409,
        "ARENA_RESULT_ACTION_UNAVAILABLE",
        "Result response is unavailable",
      );
    return this.serialize(record, viewerId);
  }
}

export function arenaChallengeStatusLabel(status: ArenaChallengeStatus): string {
  return publicStatus[status];
}
