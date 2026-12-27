import {
  arenaAthletePageSchema,
  arenaPublicChallengePageSchema,
  type ArenaAthletePage,
  type ArenaPublicChallengePage,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import { publicPicturesPath } from "./arena-passport-pictures.js";
import type { ArenaPublicReader } from "./arena-public.reader.js";

const ATHLETES_PER_PAGE = 24;
const CHALLENGES_PER_PAGE = 12;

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
        return [{ ...person, photoUrl, nickname: row.nickname, sports: row.sports }];
      }),
      nextCursor,
    });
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
