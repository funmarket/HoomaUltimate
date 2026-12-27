import {
  arenaAthletePageSchema,
  arenaPublicChallengePageSchema,
  arenaRanksSchema,
  type ArenaAthletePage,
  type ArenaAthleteQuery,
  type ArenaPublicChallengePage,
  type ArenaRankList,
  type ArenaRanks,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import {
  arenaPassportListSchema,
  type ArenaPassportList,
  type ArenaPassportListQuery,
} from "@hooma/contracts/arena-passport";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import { publicPicturesPath } from "./arena-passport-pictures.js";
import type { ArenaPublicAthleteRecord, ArenaPublicReader } from "./arena-public.reader.js";

const ATHLETES_PER_PAGE = 24;
const CHALLENGES_PER_PAGE = 12;
const PASSPORTS_PER_PAGE = 30;
const RANKED = 20;
const RISING_MS = 30 * 24 * 60 * 60 * 1000;

/** What anyone, signed in or not, may see of Arena. */
export class ArenaPublicService {
  constructor(
    private readonly reader: ArenaPublicReader,
    private readonly identity: ArenaChallengeIdentityReader,
  ) {}

  async listAthletes({ q, ...filters }: ArenaAthleteQuery): Promise<ArenaAthletePage> {
    const { rows, nextCursor } = await this.reader.listAthletes({
      ...filters,
      search: await this.search(q),
      limit: ATHLETES_PER_PAGE,
    });
    const cards = await this.cards(rows);
    return arenaAthletePageSchema.parse({ items: cards.map(({ card }) => card), nextCursor });
  }

  /** Ordered by the share of public confirmed challenges won. */
  async ranks(list: ArenaRankList): Promise<ArenaRanks> {
    if (list === "new") {
      const cards = await this.cards(await this.reader.listUnranked(RANKED));
      return arenaRanksSchema.parse({
        items: cards.map(({ card }) => ({ ...card, wins: 0, losses: 0, winPercent: null })),
      });
    }
    const since = list === "rising" ? new Date(Date.now() - RISING_MS) : null;
    const cards = await this.cards(await this.reader.listWinners({ since, limit: RANKED }));
    return arenaRanksSchema.parse({
      items: cards.map(({ card, row: { wins, losses, played } }) => ({
        ...card,
        wins,
        losses,
        winPercent: Math.round((wins / played) * 100),
      })),
    });
  }

  /** The Athletes directory: published Passports only. */
  async listPassports({ q, open, ...filters }: ArenaPassportListQuery): Promise<ArenaPassportList> {
    const { rows, nextCursor } = await this.reader.listPassports({
      ...filters,
      open: open === "true",
      search: await this.search(q),
      limit: PASSPORTS_PER_PAGE,
    });
    const people = await this.people(rows.map((row) => row.userId));
    return arenaPassportListSchema.parse({
      items: rows.flatMap(({ userId, photoMediaId, ...row }) => {
        const person = people.get(userId);
        if (!person) return [];
        const photoUrl = photoMediaId
          ? `${publicPicturesPath(person.username)}/${photoMediaId}`
          : person.photoUrl;
        return [{ ...row, ...person, photoUrl }];
      }),
      nextCursor,
    });
  }

  /** Which of these members have a Passport to open. */
  async published(usernames: readonly string[]) {
    const people = await this.identity.readPublicAthletesByUsername(usernames);
    const open = new Set(await this.reader.publishedAmong(people.map(({ userId }) => userId)));
    return {
      usernames: people.filter(({ userId }) => open.has(userId)).map(({ username }) => username),
    };
  }

  async listChallenges(input: {
    readonly ruleSet?: ArenaRuleSet | undefined;
    readonly cursor?: string | undefined;
  }): Promise<ArenaPublicChallengePage> {
    const { rows, nextCursor } = await this.reader.listChallenges({
      ...input,
      limit: CHALLENGES_PER_PAGE,
    });
    const people = await this.people(
      rows.flatMap((row) => [row.challenger.userId, row.challenged.userId]),
    );
    return arenaPublicChallengePageSchema.parse({
      items: rows.flatMap((row) => {
        const challenger = people.get(row.challenger.userId);
        const challenged = people.get(row.challenged.userId);
        // Both or nothing: a card never stands with one of its athletes missing.
        if (!challenger || !challenged) return [];
        return [
          {
            id: row.id,
            ruleSet: row.ruleSet,
            amount: row.amount,
            state: row.result || row.crowdWinner ? "COMPLETED" : "ACCEPTED",
            challenger: { ...challenger, nickname: row.challenger.nickname },
            challenged: { ...challenged, nickname: row.challenged.nickname },
            result: row.result,
            crowdWinner: row.crowdWinner,
          },
        ];
      }),
      nextCursor,
    });
  }

  private async search(text: string | undefined) {
    return text ? { text, userIds: await this.identity.findUserIdsByName(text) } : null;
  }

  /** What a Gladiator card shows, without those Identity does not let everyone see. */
  private async cards<T extends ArenaPublicAthleteRecord>(rows: readonly T[]) {
    const people = await this.people(rows.map((row) => row.userId));
    return rows.flatMap((row) => {
      const person = people.get(row.userId);
      if (!person) return [];
      const photoUrl = row.photoMediaId
        ? `${publicPicturesPath(person.username)}/${row.photoMediaId}`
        : person.photoUrl;
      const { nickname, sports, passportOpen } = row;
      return [{ row, card: { ...person, photoUrl, nickname, sports, passportOpen } }];
    });
  }

  /** Name and photo by member, without the member id, for those Identity lets everyone see. */
  private async people(userIds: readonly string[]) {
    const found = await this.identity.readPublicAthletes(userIds);
    return new Map(
      found.map(({ userId, username, displayName, photoUrl }) => [
        userId,
        { username, displayName, photoUrl },
      ]),
    );
  }
}
