import {
  arenaScoresAllowed,
  type ArenaResultAnswer,
  type ArenaScores,
} from "@hooma/contracts/arena";
import { ArenaChallengeError, liveIsForAdults } from "../domain/arena-challenge-error.js";
import type { ArenaAgeReader } from "./arena-age.reader.js";
import type { ArenaChallengeRecord } from "./arena-challenge.repository.js";
import type { ArenaChallengeService } from "./arena-challenge.service.js";
import type { ArenaResultRepository } from "./arena-result.repository.js";

/** How two athletes settle a challenge themselves, and how they hand it to the crowd. */
export class ArenaResultService {
  constructor(
    private readonly repository: ArenaResultRepository,
    private readonly challenges: ArenaChallengeService,
    private readonly ages: ArenaAgeReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async report(viewerId: string, challengeId: string, scores: ArenaScores) {
    const { ruleSet } = await this.challenges.getMine(viewerId, challengeId);
    if (!arenaScoresAllowed(ruleSet, scores.challengerScore, scores.challengedScore)) {
      throw new ArenaChallengeError(
        400,
        "ARENA_RESULT_INVALID",
        "This result does not fit the agreed challenge",
      );
    }
    return this.done(
      viewerId,
      await this.repository.report({ ...this.attempt(viewerId, challengeId), scores }),
    );
  }

  async answer(viewerId: string, challengeId: string, answer: ArenaResultAnswer) {
    const athletes = await this.challenges.athletesOf(viewerId, challengeId);
    return this.done(
      viewerId,
      await this.repository.answer({
        ...this.attempt(viewerId, challengeId),
        ...answer,
        mayGoLive: !(await this.ages.someoneIsUnder18(athletes, this.now())),
      }),
    );
  }

  async proposeTime(viewerId: string, challengeId: string, time: string) {
    const startsAt = this.ahead(time);
    await this.challenges.getMine(viewerId, challengeId);
    return this.done(
      viewerId,
      await this.repository.proposeTime({ ...this.attempt(viewerId, challengeId), startsAt }),
    );
  }

  async acceptTime(viewerId: string, challengeId: string, time: string) {
    await this.challenges.getMine(viewerId, challengeId);
    return this.done(
      viewerId,
      await this.repository.acceptTime({
        ...this.attempt(viewerId, challengeId),
        startsAt: new Date(time),
      }),
    );
  }

  async refuseTime(viewerId: string, challengeId: string) {
    await this.challenges.getMine(viewerId, challengeId);
    return this.done(
      viewerId,
      await this.repository.refuseTime(this.attempt(viewerId, challengeId)),
    );
  }

  async proposeSettle(viewerId: string, challengeId: string, time: string) {
    const startsAt = this.ahead(time);
    await this.adultsOnly(viewerId, challengeId);
    return this.done(
      viewerId,
      await this.repository.proposeSettle({ ...this.attempt(viewerId, challengeId), startsAt }),
    );
  }

  async acceptSettle(viewerId: string, challengeId: string, time: string) {
    await this.adultsOnly(viewerId, challengeId);
    return this.done(
      viewerId,
      await this.repository.acceptSettle({
        ...this.attempt(viewerId, challengeId),
        startsAt: new Date(time),
      }),
    );
  }

  async leave(viewerId: string, challengeId: string) {
    await this.challenges.getMine(viewerId, challengeId);
    return this.done(viewerId, await this.repository.leave(this.attempt(viewerId, challengeId)));
  }

  private ahead(time: string) {
    const startsAt = new Date(time);
    if (startsAt > this.now()) return startsAt;
    throw new ArenaChallengeError(
      400,
      "ARENA_CHALLENGE_IN_PAST",
      "Pick a time that has not passed",
    );
  }

  private attempt(actorUserId: string, challengeId: string) {
    return { challengeId, actorUserId, now: this.now() };
  }

  private async adultsOnly(viewerId: string, challengeId: string) {
    const athletes = await this.challenges.athletesOf(viewerId, challengeId);
    if (await this.ages.someoneIsUnder18(athletes, this.now())) throw liveIsForAdults();
  }

  private done(viewerId: string, record: ArenaChallengeRecord | null) {
    if (record) return this.challenges.serialize(record, viewerId);
    throw new ArenaChallengeError(
      409,
      "ARENA_RESULT_ACTION_UNAVAILABLE",
      "This challenge has changed. Open it again to see where it is.",
    );
  }
}
