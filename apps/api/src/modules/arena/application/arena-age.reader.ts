export interface ArenaAgeReader {
  /** By the birth dates athletes gave. One who gave none is not known to be under 18. */
  someoneIsUnder18(userIds: readonly string[], now: Date): Promise<boolean>;
}
