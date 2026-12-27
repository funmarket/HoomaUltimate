import {
  arenaLiveChallengeSchema,
  arenaOwnStreamSchema,
  parseStreamLink,
  type ArenaLiveChallenge,
  type ArenaOwnStream,
} from "@hooma/contracts/arena-live";
import { ARENA_ADULT_AGE, ageOn } from "@hooma/contracts/arena-passport";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import { ArenaChallengeError } from "../domain/arena-challenge-error.js";
import type { ArenaLiveChallengeRecord, ArenaLiveRepository } from "./arena-live.repository.js";

const WATCHABLE = new Set(["ACCEPTED", "RESULT_PENDING", "COMPLETED"]);

const notFound = () =>
  new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Challenge not found");
const unavailable = (message: string) =>
  new ArenaChallengeError(409, "ARENA_LIVE_UNAVAILABLE", message);

/** The two athletes' own streams. HOOMA stores where to look, never any video. */
export class ArenaLiveService {
  constructor(
    private readonly repository: ArenaLiveRepository,
    private readonly identity: ArenaChallengeIdentityReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getOwn(userId: string, challengeId: string): Promise<ArenaOwnStream> {
    const record = await this.asParticipant(userId, challengeId);
    const own = record.streams.find((stream) => stream.userId === userId);
    return arenaOwnStreamSchema.parse({
      viewerRole: userId === record.challengerUserId ? "CHALLENGER" : "CHALLENGED",
      stream: own
        ? { provider: own.provider, ref: own.ref, liveAt: own.liveAt?.toISOString() ?? null }
        : null,
    });
  }

  async setStream(userId: string, challengeId: string, value: string): Promise<ArenaOwnStream> {
    const record = await this.canStream(userId, challengeId);
    const link = parseStreamLink(value);
    if (!link) {
      throw new ArenaChallengeError(
        400,
        "ARENA_STREAM_LINK_INVALID",
        "Paste a YouTube video link or a Twitch channel link.",
      );
    }
    const own = record.streams.find((stream) => stream.userId === userId);
    const same = own?.provider === link.provider && own.ref === link.ref;
    await this.repository.saveStream(challengeId, {
      userId,
      ...link,
      liveAt: same ? own.liveAt : null,
    });
    return this.getOwn(userId, challengeId);
  }

  async goLive(userId: string, challengeId: string): Promise<ArenaOwnStream> {
    const record = await this.canStream(userId, challengeId);
    const own = record.streams.find((stream) => stream.userId === userId);
    if (!own) throw unavailable("Add your live link first.");
    if (!own.liveAt) {
      await this.repository.saveStream(challengeId, { ...own, liveAt: this.now() });
    }
    return this.getOwn(userId, challengeId);
  }

  async removeStream(userId: string, challengeId: string): Promise<ArenaOwnStream> {
    await this.asParticipant(userId, challengeId);
    await this.repository.deleteStream(challengeId, userId);
    return this.getOwn(userId, challengeId);
  }

  async getPublic(challengeId: string): Promise<ArenaLiveChallenge> {
    const record = await this.repository.findChallenge(challengeId);
    if (!record || record.visibility !== "PUBLIC" || !WATCHABLE.has(record.status)) {
      throw notFound();
    }
    const people = await this.identity.readPublicAthletes([
      record.challengerUserId,
      record.challengedUserId,
    ]);
    const athlete = (userId: string, nickname: string | null) => {
      const found = people.find((person) => person.userId === userId);
      if (!found) throw notFound();
      const { username, displayName, photoUrl } = found;
      return { username, displayName, photoUrl, nickname };
    };
    return arenaLiveChallengeSchema.parse({
      id: record.id,
      ruleSet: record.ruleSet,
      amount: record.amount,
      challenger: athlete(record.challengerUserId, record.challengerNickname),
      challenged: athlete(record.challengedUserId, record.challengedNickname),
      streams: record.streams
        .filter((stream) => stream.liveAt)
        .map((stream) => ({
          role: stream.userId === record.challengerUserId ? "CHALLENGER" : "CHALLENGED",
          provider: stream.provider,
          ref: stream.ref,
          liveAt: stream.liveAt?.toISOString(),
        }))
        // The challenger is always shown first.
        .sort((a, b) => b.role.localeCompare(a.role)),
    });
  }

  private async asParticipant(
    userId: string,
    challengeId: string,
  ): Promise<ArenaLiveChallengeRecord> {
    const record = await this.repository.findChallenge(challengeId);
    if (!record || ![record.challengerUserId, record.challengedUserId].includes(userId)) {
      throw notFound();
    }
    return record;
  }

  private async canStream(userId: string, challengeId: string) {
    const record = await this.asParticipant(userId, challengeId);
    if (record.status !== "ACCEPTED" || record.visibility !== "PUBLIC") {
      throw unavailable("Only an accepted challenge that everyone can see can go live.");
    }
    const born = await this.repository.readBirthDate(userId);
    if (born && ageOn(born.toISOString().slice(0, 10), this.now()) < ARENA_ADULT_AGE) {
      throw unavailable(`Live is for athletes ${ARENA_ADULT_AGE} and over.`);
    }
    return record;
  }
}
