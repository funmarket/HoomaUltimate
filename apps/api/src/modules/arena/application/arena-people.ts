import type { ArenaChallengeIdentityReader } from "../../identity/application/arena-challenge-identity.reader.js";

export type ArenaPartyRecord = {
  readonly userId: string;
  readonly nickname: string | null;
  /** They show a Gladiator card anyone can open. */
  readonly cardOpen: boolean;
};

/** What Arena itself knows of a person beside a challenge or a live. */
export interface ArenaPartyReader {
  readParties(userIds: readonly string[]): Promise<readonly ArenaPartyRecord[]>;
}

/** The people everyone may see, by member id, which never leaves the API. */
export class ArenaPeople {
  constructor(
    private readonly identity: Pick<ArenaChallengeIdentityReader, "readPublicAthletes">,
    private readonly parties: ArenaPartyReader,
  ) {}

  async read(userIds: readonly string[]) {
    const ids = [...new Set(userIds)];
    const [found, parties] = await Promise.all([
      this.identity.readPublicAthletes(ids),
      this.parties.readParties(ids),
    ]);
    return new Map(
      found.map(({ userId, username, displayName, photoUrl }) => {
        const party = parties.find((one) => one.userId === userId);
        const nickname = party?.nickname ?? null;
        const cardOpen = party?.cardOpen ?? false;
        return [userId, { username, displayName, photoUrl, nickname, cardOpen }];
      }),
    );
  }
}
