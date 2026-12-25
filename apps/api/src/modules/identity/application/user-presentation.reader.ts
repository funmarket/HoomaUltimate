export interface UserPresentationSummary {
  readonly userId: string;
  readonly displayName: string;
  readonly username: string;
  readonly photoUrl: string | null;
}

export interface UserPresentationReader {
  findByUserIds(userIds: readonly string[]): Promise<readonly UserPresentationSummary[]>;
}

/** Finds the member behind a public username, in any letter case. */
export interface UsernameReader {
  findByUsername(username: string): Promise<UserPresentationSummary | null>;
}
