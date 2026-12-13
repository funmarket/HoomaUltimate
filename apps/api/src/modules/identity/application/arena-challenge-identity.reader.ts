export type ArenaChallengeIdentity = {
  readonly userId: string;
  readonly username: string;
  readonly displayName: string;
  readonly photoUrl: string | null;
};

/** Identity-owned, minimal lookup used internally by Arena after participant authorization. */
export interface ArenaChallengeIdentityReader {
  findUserIdByUsername(username: string): Promise<string | null>;
  readAuthorizedParticipants(userIds: readonly string[]): Promise<ArenaChallengeIdentity[]>;
}
