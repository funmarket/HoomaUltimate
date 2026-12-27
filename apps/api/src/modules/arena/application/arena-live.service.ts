import {
  ARENA_LIVE_EARLY_MS,
  ARENA_NO_SHOW_MS,
  arenaLiveChallengeSchema,
  arenaLiveListSchema,
  arenaOwnStreamSchema,
  parseStreamLink,
  type ArenaLiveChallenge,
  type ArenaLiveList,
  type ArenaOwnStream,
} from "@hooma/contracts/arena-live";
import type { ArenaSide } from "@hooma/contracts/arena-vote";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import { ArenaChallengeError, liveIsForAdults } from "../domain/arena-challenge-error.js";
import type { ArenaAgeReader } from "./arena-age.reader.js";
import type {
  ArenaLiveChallengeRecord,
  ArenaLiveRepository,
  ArenaStreamRecord,
} from "./arena-live.repository.js";

const WATCHABLE = new Set(["ACCEPTED", "COMPLETED"]);

/** A stream nobody finished stops counting as live after this long. */
const LIVE_FOR_MS = 3 * 60 * 60_000;

const notFound = () =>
  new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Challenge not found");
const unavailable = (message: string) =>
  new ArenaChallengeError(409, "ARENA_LIVE_UNAVAILABLE", message);
const sideOf = (record: ArenaLiveChallengeRecord, userId: string): ArenaSide =>
  userId === record.challengerUserId ? "CHALLENGER" : "CHALLENGED";

/** The two athletes' own streams. HOOMA stores where to look, never any video. */
export class ArenaLiveService {
  constructor(
    private readonly repository: ArenaLiveRepository,
    private readonly identity: ArenaChallengeIdentityReader,
    private readonly ages: ArenaAgeReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getOwn(userId: string, challengeId: string): Promise<ArenaOwnStream> {
    const record = await this.asParticipant(userId, challengeId);
    const own = record.streams.find((stream) => stream.userId === userId);
    return arenaOwnStreamSchema.parse({
      viewerRole: sideOf(record, userId),
      stream: own
        ? {
            provider: own.provider,
            ref: own.ref,
            liveAt: own.liveAt?.toISOString() ?? null,
            finishedAt: own.finishedAt?.toISOString() ?? null,
          }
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
    // Once the vote runs, a restarted stream is a new address, not a way out of the vote.
    const keep = same || record.voteClosesAt !== null;
    await this.save(challengeId, {
      userId,
      ...link,
      liveAt: keep ? (own?.liveAt ?? null) : null,
      finishedAt: keep ? (own?.finishedAt ?? null) : null,
    });
    return this.getOwn(userId, challengeId);
  }

  async goLive(userId: string, challengeId: string): Promise<ArenaOwnStream> {
    const record = await this.canStream(userId, challengeId);
    const own = record.streams.find((stream) => stream.userId === userId);
    if (!own) throw unavailable("Add your live link first.");
    if (!own.liveAt) {
      this.assertInTime(record.startsAt);
      await this.save(challengeId, { ...own, liveAt: this.now() });
    }
    return this.getOwn(userId, challengeId);
  }

  async finish(userId: string, challengeId: string): Promise<ArenaOwnStream> {
    const record = await this.asParticipant(userId, challengeId);
    const own = record.streams.find((stream) => stream.userId === userId);
    if (!own?.liveAt) throw unavailable("Say you are live first.");
    if (!own.finishedAt) {
      await this.save(challengeId, { ...own, finishedAt: this.now() });
    }
    return this.getOwn(userId, challengeId);
  }

  async listLive(): Promise<ArenaLiveList> {
    const rows = await this.repository.listLive(new Date(this.now().getTime() - LIVE_FOR_MS));
    const people = await this.identity.readPublicAthletes(
      rows.flatMap((row) => [row.challengerUserId, row.challengedUserId]),
    );
    const athlete = (userId: string, nickname: string | null) => {
      const found = people.find((person) => person.userId === userId);
      if (!found) return null;
      const { username, displayName, photoUrl } = found;
      return { username, displayName, photoUrl, nickname };
    };
    return arenaLiveListSchema.parse({
      items: rows.flatMap((row) => {
        const challenger = athlete(row.challengerUserId, row.challengerNickname);
        const challenged = athlete(row.challengedUserId, row.challengedNickname);
        if (!challenger || !challenged) return [];
        const { id, ruleSet, amount, voting } = row;
        return [{ id, ruleSet, amount, voting, challenger, challenged }];
      }),
    });
  }

  async removeStream(userId: string, challengeId: string): Promise<ArenaOwnStream> {
    await this.asParticipant(userId, challengeId);
    if (!(await this.repository.deleteStream(challengeId, userId))) {
      throw unavailable("Voting has started. Tap Finished instead.");
    }
    return this.getOwn(userId, challengeId);
  }

  /** A member says a video does not belong here. Enough of them hide it; the vote goes on. */
  async reportStream(userId: string, challengeId: string, side: ArenaSide): Promise<void> {
    const record = await this.asWatchable(challengeId);
    if ([record.challengerUserId, record.challengedUserId].includes(userId)) {
      throw unavailable("The two athletes can't report each other's video.");
    }
    const stream = record.streams.find((one) => one.liveAt && sideOf(record, one.userId) === side);
    if (!stream) throw unavailable("There is no video to report.");
    await this.repository.reportStream(challengeId, stream.userId, userId);
  }

  async getPublic(challengeId: string): Promise<ArenaLiveChallenge> {
    const record = await this.asWatchable(challengeId);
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
      startsAt: record.startsAt?.toISOString() ?? null,
      streams: record.streams
        .filter((stream) => stream.liveAt && !record.hiddenUserIds.includes(stream.userId))
        .map((stream) => ({
          role: sideOf(record, stream.userId),
          provider: stream.provider,
          ref: stream.ref,
          liveAt: stream.liveAt?.toISOString(),
        }))
        // The challenger is always shown first.
        .sort((a, b) => b.role.localeCompare(a.role)),
      hiddenStreams: record.hiddenUserIds
        .map((id) => sideOf(record, id))
        .sort((a, b) => b.localeCompare(a)),
      vote: record.voteClosesAt && {
        total: record.voteCount,
        closesAt: record.voteClosesAt.toISOString(),
        open: record.status === "ACCEPTED" && record.voteClosesAt > this.now(),
        tally: record.tally,
      },
      resolution: record.resolution,
      winner: record.winnerUserId && sideOf(record, record.winnerUserId),
    });
  }

  private async asWatchable(challengeId: string): Promise<ArenaLiveChallengeRecord> {
    const record = await this.repository.findChallenge(challengeId);
    if (
      !record ||
      record.visibility !== "PUBLIC" ||
      record.decidedBy !== "CROWD" ||
      !WATCHABLE.has(record.status)
    ) {
      throw notFound();
    }
    return record;
  }

  private async save(challengeId: string, stream: ArenaStreamRecord) {
    if (!(await this.repository.saveStream(challengeId, stream))) {
      throw unavailable("This challenge is over.");
    }
  }

  private assertInTime(startsAt: Date | null) {
    if (!startsAt) return;
    const late = this.now().getTime() - startsAt.getTime();
    if (late < -ARENA_LIVE_EARLY_MS) {
      throw unavailable("You can go live from 30 minutes before the start.");
    }
    if (late > ARENA_NO_SHOW_MS) {
      throw unavailable("The time to go live ended 30 minutes after the start.");
    }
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
    if (
      record.status !== "ACCEPTED" ||
      record.visibility !== "PUBLIC" ||
      record.decidedBy !== "CROWD"
    ) {
      throw unavailable("Only an accepted challenge the crowd decides can go live.");
    }
    if (await this.ages.someoneIsUnder18([userId], this.now())) throw liveIsForAdults();
    return record;
  }
}
