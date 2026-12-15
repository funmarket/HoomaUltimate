/**
 * Consumer-owned port: Tournament asks whether fixtures are being officiated before it changes their participants or
 * records a manual result. Officiating owns the answer and implements this port; Tournament never reads Officiating's
 * tables itself.
 *
 * `tx` is the opaque transaction handle minted by Tournament's repository. The caller must already hold the Tournament
 * row lock, which is the first lock in the order `Tournament row -> OfficiatingMatch row`. Officiating's commands take
 * the same Tournament lock before they touch an OfficiatingMatch row, so the officiated state cannot change while the
 * caller holds the lock; the implementation reads without a second lock.
 */
export interface FixtureOfficiationGuard {
  /** Only an operational timeout releases the protection for the competition owner's result command. */
  hasTimedOut?(tx: unknown, matchId: string): Promise<boolean>;
  /** Returns the subset of `tournamentMatchIds` that is officiated: enabled, or kicked off. */
  officiatedMatchIds(
    tx: unknown,
    tournamentMatchIds: readonly string[],
  ): Promise<readonly string[]>;
}
