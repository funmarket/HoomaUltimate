/** Atomic Challenge acceptance: re-checks both Teams' readiness, then creates the one TeamGame. */
export interface TeamChallengeAcceptanceRepository {
  /** Returns the accepted Challenge, or null when its state changed or it no longer exists. */
  accept(challengeId: string, actorUserId: string): Promise<unknown | null>;
}
