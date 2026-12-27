import {
  arenaAthletePageSchema,
  arenaPublicChallengePageSchema,
  type ArenaAthletePage,
  type ArenaPublicChallengePage,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import {
  arenaPassportListSchema,
  type ArenaPassportList,
  type ArenaPassportListQuery,
} from "@hooma/contracts/arena-passport";
import type { AthletesSport } from "@hooma/contracts/athletes";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import { publicPicturesPath } from "./arena-passport-pictures.js";
import type { ArenaPublicReader } from "./arena-public.reader.js";

const ATHLETES_PER_PAGE = 24;
const CHALLENGES_PER_PAGE = 12;
const PASSPORTS_PER_PAGE = 30;

/** What anyone, signed in or not, may see of Arena. */
export class ArenaPublicService {
  constructor(
    private readonly reader: ArenaPublicReader,
    private readonly identity: ArenaChallengeIdentityReader,
  ) {}

  async listAthletes(input: {
    readonly sport?: AthletesSport | undefined;
    readonly cursor?: string | undefined;
  }): Promise<ArenaAthletePage> {
    const { rows, nextCursor } = await this.reader.listAthletes({
      ...input,
      limit: ATHLETES_PER_PAGE,
    });
    const people = await this.people(rows.map((row) => row.userId));
    return arenaAthletePageSchema.parse({
      items: rows.flatMap((row) => {
        const person = people.get(row.userId);
        if (!person) return [];
        const photoUrl = row.photoMediaId
          ? `${publicPicturesPath(person.username)}/${row.photoMediaId}`
          : person.photoUrl;
        const { nickname, sports, passportOpen } = row;
        return [{ ...person, photoUrl, nickname, sports, passportOpen }];
      }),
      nextCursor,
    });
  }

  /** The Athletes directory: published Passports only. */
  async listPassports({
    q,
    open,
    ...filters
  }: ArenaPassportListQuery): Promise<ArenaPassportList> {
    const search = q ? { text: q, userIds: await this.identity.findUserIdsByName(q) } : null;
    const { rows, nextCursor } = await this.reader.listPassports({
      ...filters,
      open: open === "true",
      search,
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
