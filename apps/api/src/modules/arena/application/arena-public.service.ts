import { arenaAthletePageSchema, type ArenaAthletePage } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";
import type { ArenaPublicReader } from "./arena-public.reader.js";

const ATHLETES_PER_PAGE = 24;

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
    const people = new Map(
      (await this.identity.readPublicAthletes(rows.map((row) => row.userId))).map((one) => [
        one.userId,
        one,
      ]),
    );
    return arenaAthletePageSchema.parse({
      items: rows.flatMap((row) => {
        const person = people.get(row.userId);
        return person
          ? [
              {
                username: person.username,
                displayName: person.displayName,
                photoUrl: person.photoUrl,
                nickname: row.nickname,
                sports: row.sports,
              },
            ]
          : [];
      }),
      nextCursor,
    });
  }
}
