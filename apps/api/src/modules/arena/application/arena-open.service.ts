import { randomUUID } from "node:crypto";
import {
  arenaRules,
  type ArenaChallenge,
  type ArenaChallengeVisibility,
  type ArenaRank,
} from "@hooma/contracts/arena";
import {
  arenaOpenChallengePageSchema,
  arenaOpenChallengeSchema,
  arenaOpenChallengeViewSchema,
  arenaOwnOpenChallengesSchema,
  type ArenaOpenChallenge,
  type ArenaOpenChallengeCreate,
  type ArenaOpenChallengePage,
  type ArenaOpenChallengeView,
  type ArenaOwnOpenChallenges,
} from "@hooma/contracts/arena-open";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import {
  ArenaChallengeError,
  joinArenaFirst,
  liveIsForAdults,
} from "../domain/arena-challenge-error.js";
import { tooYoungForArena } from "../domain/arena-age.js";
import { arenaMeeting } from "../domain/arena-meeting.js";
import type { ArenaAgeReader } from "./arena-age.reader.js";
import type {
  ArenaOpenRecord,
  ArenaOpenRefusal,
  ArenaOpenRepository,
} from "./arena-open.repository.js";
import type { ArenaPeople } from "./arena-people.js";

const PER_PAGE = 12;
const TAKERS_SHOWN = 50;

const notFound = () =>
  new ArenaChallengeError(404, "ARENA_CHALLENGE_NOT_FOUND", "Challenge not found");
const unavailable = (message: string) =>
  new ArenaChallengeError(409, "ARENA_OPEN_UNAVAILABLE", message);
const refused = (why: ArenaOpenRefusal) =>
  why === "NOT_JOINED" ? joinArenaFirst() : unavailable("This challenge is no longer open.");

/** Challenges that still look for an opponent: posted for everyone, or sent as a link. */
export class ArenaOpenService {
  constructor(
    private readonly repository: ArenaOpenRepository,
    private readonly identity: Pick<ArenaChallengeIdentityReader, "findUserIdByUsername">,
    private readonly people: Pick<ArenaPeople, "read">,
    private readonly ages: ArenaAgeReader,
    private readonly athletes: { records(userIds: readonly string[]): Promise<ArenaRank[]> },
    private readonly challenges: {
      getMine(viewerId: string, challengeId: string): Promise<ArenaChallenge>;
    },
    private readonly now: () => Date = () => new Date(),
  ) {}

  async post(userId: string, input: ArenaOpenChallengeCreate): Promise<ArenaOpenChallenge> {
    if (await this.ages.someoneIsUnder16([userId], this.now())) throw tooYoungForArena();
    if (input.decidedBy === "CROWD") await this.allowLive(userId);
    const { startsAt, place, over16, ...terms } = input;
    void over16; // The contract already required it; a post keeps no copy.
    // Nobody can guess it: for a link it is all a friend needs.
    const id = randomUUID();
    const created = await this.repository.create({
      id,
      userId,
      sport: arenaRules(input.ruleSet).sport,
      ...terms,
      ...arenaMeeting({ startsAt, place }, this.now()),
    });
    if (!created) throw joinArenaFirst();
    return this.getPublic(id);
  }

  async listForEveryone(cursor?: string): Promise<ArenaOpenChallengePage> {
    const now = this.now();
    const { rows, nextCursor } = await this.repository.listForEveryone({
      cursor,
      limit: PER_PAGE,
      now,
    });
    return arenaOpenChallengePageSchema.parse({ items: await this.shown(rows), nextCursor });
  }

  /** What anyone holding its address may see. */
  async getPublic(id: string): Promise<ArenaOpenChallenge> {
    const record = await this.repository.find(id);
    if (!record || record.hiddenAt) throw notFound();
    const [shown] = await this.shown([record]);
    if (!shown) throw notFound();
    return arenaOpenChallengeSchema.parse(shown);
  }

  async get(viewerId: string, id: string): Promise<ArenaOpenChallengeView> {
    const record = await this.repository.find(id);
    const own = record?.userId === viewerId;
    if (!record || (record.hiddenAt && !own)) throw notFound();
    const [shown] = await this.shown([record]);
    if (!shown) throw notFound();
    const takers = record.closedAt ? [] : await this.repository.listTakers(id, TAKERS_SHOWN);
    const party = own || record.agreed?.opponentUserId === viewerId;
    return arenaOpenChallengeViewSchema.parse({
      ...shown,
      role: own ? "OWNER" : takers.includes(viewerId) ? "TAKER" : null,
      place: own ? record.place : null,
      takers: own ? await this.athletes.records(takers) : [],
      challengeId: party ? (record.agreed?.challengeId ?? null) : null,
    });
  }

  async listOwn(userId: string): Promise<ArenaOwnOpenChallenges> {
    const { posted, takenIds } = await this.repository.listOwn(userId, this.now());
    const shown = await this.shown(posted);
    return arenaOwnOpenChallengesSchema.parse({
      posted: shown.map((one) => ({
        ...one,
        takerCount: posted.find(({ id }) => id === one.id)?.takerCount ?? 0,
      })),
      takenIds,
    });
  }

  async take(userId: string, id: string): Promise<ArenaOpenChallengeView> {
    if (await this.ages.someoneIsUnder16([userId], this.now())) throw tooYoungForArena();
    const record = await this.wanted(userId, id, "EVERYONE");
    if (record.decidedBy === "CROWD") await this.allowLive(userId);
    const why = await this.repository.take(id, userId, this.now());
    if (why) throw refused(why);
    return this.get(userId, id);
  }

  async leave(userId: string, id: string): Promise<ArenaOpenChallengeView> {
    await this.repository.leave(id, userId);
    return this.get(userId, id);
  }

  /** The owner of a post picks one of those who want it. */
  async choose(userId: string, id: string, username: string): Promise<ArenaChallenge> {
    const record = await this.owned(userId, id);
    const opponentUserId = await this.identity.findUserIdByUsername(username);
    if (record.audience !== "EVERYONE" || !opponentUserId) throw refused("CLOSED");
    return this.agree(record, opponentUserId, "PUBLIC", userId);
  }

  /** Whoever opens a friend link first and says yes is the opponent. */
  async accept(
    userId: string,
    id: string,
    visibility: ArenaChallengeVisibility,
  ): Promise<ArenaChallenge> {
    if (await this.ages.someoneIsUnder16([userId], this.now())) throw tooYoungForArena();
    const record = await this.wanted(userId, id, "LINK");
    // The crowd can only decide what it sees; any other challenge is public when both say so.
    const both = record.decidedBy === "CROWD" ? "PUBLIC" : visibility;
    return this.agree(record, userId, record.visibility === "PUBLIC" ? both : "PRIVATE", userId);
  }

  async takeDown(userId: string, id: string): Promise<void> {
    await this.owned(userId, id);
    await this.repository.close(id, this.now());
  }

  async report(userId: string, id: string): Promise<void> {
    const record = await this.repository.find(id);
    if (!record || record.hiddenAt) throw notFound();
    if (record.userId === userId) throw unavailable("This is your own challenge.");
    await this.repository.report(id, userId, this.now());
  }

  private async agree(
    record: ArenaOpenRecord,
    opponentUserId: string,
    visibility: ArenaChallengeVisibility,
    viewerId: string,
  ) {
    if (record.decidedBy === "CROWD") await this.allowLive(opponentUserId);
    const agreed = await this.repository.agree({
      id: record.id,
      ownerUserId: record.userId,
      opponentUserId,
      visibility,
      now: this.now(),
    });
    if (typeof agreed === "string") throw refused(agreed);
    return this.challenges.getMine(viewerId, agreed.challengeId);
  }

  /** Somebody else's, of the kind this answer belongs to. */
  private async wanted(userId: string, id: string, audience: ArenaOpenRecord["audience"]) {
    const record = await this.repository.find(id);
    if (!record || record.hiddenAt) throw notFound();
    if (record.userId === userId) throw unavailable("This is your own challenge.");
    if (record.audience !== audience) throw refused("CLOSED");
    return record;
  }

  private async owned(userId: string, id: string) {
    const record = await this.repository.find(id);
    if (!record || record.userId !== userId) throw notFound();
    return record;
  }

  private async allowLive(userId: string) {
    if (await this.ages.someoneIsUnder18([userId], this.now())) throw liveIsForAdults();
  }

  /** Never the place, and not without a person everyone may see. */
  private async shown(records: readonly ArenaOpenRecord[]) {
    const now = this.now();
    const people = await this.people.read(records.map(({ userId }) => userId));
    return records.flatMap((record) => {
      const challenger = people.get(record.userId);
      if (!challenger) return [];
      const { id, audience, ruleSet, amount, title, winRule, rules } = record;
      const { decidedBy, visibility } = record;
      return [
        {
          ...{ id, audience, ruleSet, amount, title, winRule, rules },
          ...{ decidedBy, visibility, challenger },
          startsAt: record.startsAt.toISOString(),
          open: !record.closedAt && !record.hiddenAt && record.expiresAt > now,
          expiresAt: record.expiresAt.toISOString(),
        },
      ];
    });
  }
}
