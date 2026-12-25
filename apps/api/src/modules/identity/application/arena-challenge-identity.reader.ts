export type ArenaChallengeIdentity = {
  readonly userId: string;
  readonly username: string;
  readonly displayName: string;
  readonly photoUrl: string | null;
};

/** Identity-owned, minimal lookups for Arena. */
export interface ArenaChallengeIdentityReader {
  findUserIdByUsername(username: string): Promise<string | null>;
  /** For a party to the challenge; Arena checks that first. */
  readAuthorizedParticipants(userIds: readonly string[]): Promise<ArenaChallengeIdentity[]>;
  /** For anyone. Members who are banned or whose account is closed are left out. */
  readPublicAthletes(userIds: readonly string[]): Promise<ArenaChallengeIdentity[]>;
}
