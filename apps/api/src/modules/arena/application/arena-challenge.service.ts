import {
  arenaChallengePageSchema,
  arenaChallengeSchema,
  arenaRivalrySummarySchema,
  arenaRules,
  type ArenaChallenge,
  type ArenaChallengeCounter,
  type ArenaChallengeCreate,
  type ArenaChallengePage,
  type ArenaChallengeVisibility,
} from "@hooma/contracts/arena";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import { ArenaChallengeError, liveIsForAdults } from "../domain/arena-challenge-error.js";
import { tooYoungForArena } from "../domain/arena-age.js";
import { arenaMeeting } from "../domain/arena-meeting.js";
import type { ArenaAgeReader } from "./arena-age.reader.js";
import type {
  ArenaChallengeRecord,
  ArenaChallengeRepository,
} from "./arena-challenge.repository.js";

export class ArenaChallengeService {
  constructor(
    private readonly repository: ArenaChallengeRepository,
    private readonly identity: ArenaChallengeIdentityReader,
    private readonly ages: ArenaAgeReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async serialize(record: ArenaChallengeRecord, viewerId: string): Promise<ArenaChallenge> {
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
    const role = (userId: string) =>
      userId === record.challengerUserId ? "CHALLENGER" : "CHALLENGED";
    const own = record.streams.find((stream) => stream.userId === viewerId);
    return arenaChallengeSchema.parse({
      id: record.id,
      sport: record.sport,
      ruleSet: record.ruleSet,
      amount: record.amount,
      title: record.title,
      winRule: record.winRule,
      rules: record.rules,
      startsAt: record.startsAt.toISOString(),
      place: record.place,
      status: record.status,
      visibility: record.visibility,
      decidedBy: record.decidedBy,
      viewerRole: role(viewerId),
      challenger: {
        username: challenger.username,
        displayName: challenger.displayName,
        photoUrl: challenger.photoUrl,
        nickname: record.challengerNickname,
        enrolled: record.challengerEnrolled,
        cardOpen: record.challengerCardOpen,
      },
      challenged: {
        username: challenged.username,
        displayName: challenged.displayName,
        photoUrl: challenged.photoUrl,
        nickname: record.challengedNickname,
        enrolled: record.challengedEnrolled,
        cardOpen: record.challengedCardOpen,
      },
      resultProposals: record.resultProposals.map(({ submittedByUserId, ...proposal }) => ({
        ...proposal,
        submittedByRole: role(submittedByUserId),
        createdAt: proposal.createdAt.toISOString(),
      })),
      resultDueAt: record.resultDueAt?.toISOString() ?? null,
      settle: record.settle && {
        startsAt: record.settle.startsAt.toISOString(),
        proposedByRole: role(record.settle.proposedByUserId),
      },
      viewerStream: own?.liveAt ? (own.finishedAt ? "FINISHED" : "LIVE") : null,
      resolution: record.resolution,
      winner: record.winnerUserId && role(record.winnerUserId),
      tally: record.tally,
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
    return this.serialize(await this.ownRecord(viewerId, challengeId), viewerId);
  }

  /** Both athletes of a challenge the viewer takes part in. */
  async athletesOf(viewerId: string, challengeId: string): Promise<readonly string[]> {
    const { challengerUserId, challengedUserId } = await this.ownRecord(viewerId, challengeId);
    return [challengerUserId, challengedUserId];
  }

  private async ownRecord(viewerId: string, challengeId: string) {
    const record = await this.repository.getForUser(challengeId, viewerId, this.now());
    if (!record)
      throw new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Challenge not found");
    return record;
  }

  async getRivalry(viewerId: string, challengeId: string) {
    const challenge = await this.ownRecord(viewerId, challengeId);
    if (challenge.status !== "COMPLETED") {
      throw new ArenaChallengeError(
        409,
        "ARENA_RIVALRY_NOT_AVAILABLE",
        "Rivalry records are available once a challenge is over",
      );
    }
    const summary = await this.repository.getRivalrySummary(
      challengeId,
      viewerId,
      arenaRules(challenge.ruleSet).measure === "TIME",
    );
    return arenaRivalrySummarySchema.parse(summary);
  }

  async challenge(viewerId: string, input: ArenaChallengeCreate): Promise<ArenaChallenge> {
    const challengedId = await this.identity.findUserIdByUsername(input.username);
    if (!challengedId || challengedId === viewerId) {
      throw new ArenaChallengeError(
        404,
        "ARENA_OPPONENT_UNAVAILABLE",
        "Eligible opponent not found",
      );
    }
    if (await this.ages.someoneIsUnder16([viewerId], this.now())) throw tooYoungForArena();
    if (input.decidedBy === "CROWD") await this.allowLive(viewerId);
    const sport = arenaRules(input.ruleSet).sport;
    const record = await this.repository.createPending({
      challengerUserId: viewerId,
      challengedUserId: challengedId,
      sport,
      ruleSet: input.ruleSet,
      amount: input.amount,
      title: input.title,
      winRule: input.winRule,
      rules: input.rules,
      visibility: input.visibility,
      decidedBy: input.decidedBy,
      ...arenaMeeting(input, this.now()),
    });
    if (record === "SPORT_MISSING") {
      throw new ArenaChallengeError(
        409,
        "ARENA_SPORT_MISSING",
        "Challenge not sent. Join Arena first.",
      );
    }
    if (!record) {
      throw new ArenaChallengeError(
        404,
        "ARENA_OPPONENT_UNAVAILABLE",
        "Challenge not sent. This person is not taking challenges in Arena.",
      );
    }
    return this.serialize(record, viewerId);
  }

  async transition(
    viewerId: string,
    challengeId: string,
    action: "ACCEPT" | "DECLINE" | "CANCEL",
    visibility: ArenaChallengeVisibility = "PRIVATE",
  ) {
    if (action === "ACCEPT" && (await this.ages.someoneIsUnder16([viewerId], this.now()))) {
      throw tooYoungForArena();
    }
    if (action === "ACCEPT" && (await this.isLive(viewerId, challengeId))) {
      await this.allowLive(viewerId);
    }
    const record = await this.repository.transitionPending({
      challengeId,
      actorUserId: viewerId,
      action,
      visibility,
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

  /** A member says the athletes' own name for a public challenge does not belong here. */
  async report(viewerId: string, challengeId: string): Promise<void> {
    if (!(await this.repository.report(challengeId, viewerId, this.now()))) {
      throw new ArenaChallengeError(
        409,
        "ARENA_CHALLENGE_STATE_CONFLICT",
        "There is nothing to report here.",
      );
    }
  }

  async makePrivate(viewerId: string, challengeId: string) {
    const record = await this.repository.makePrivate(challengeId, viewerId);
    if (!record)
      throw new ArenaChallengeError(
        409,
        "ARENA_CHALLENGE_STATE_CONFLICT",
        "A live challenge stays public until it is decided.",
      );
    return this.serialize(record, viewerId);
  }

  async counter(viewerId: string, challengeId: string, input: ArenaChallengeCounter) {
    if (await this.isLive(viewerId, challengeId)) {
      await this.allowLive(viewerId);
      if (!input.startsAt) {
        throw new ArenaChallengeError(
          400,
          "ARENA_CHALLENGE_TIME_REQUIRED",
          "Choose when you both go live",
        );
      }
    }
    const record = await this.repository.counterPending({
      challengeId,
      actorUserId: viewerId,
      ...arenaMeeting(input, this.now()),
    });
    if (!record)
      throw new ArenaChallengeError(
        409,
        "ARENA_CHALLENGE_STATE_CONFLICT",
        "Challenge action is unavailable",
      );
    return this.serialize(record, viewerId);
  }

  private async isLive(viewerId: string, challengeId: string) {
    const record = await this.repository.getForUser(challengeId, viewerId, this.now());
    return record?.decidedBy === "CROWD";
  }

  private async allowLive(viewerId: string) {
    if (await this.ages.someoneIsUnder18([viewerId], this.now())) throw liveIsForAdults();
  }
}
