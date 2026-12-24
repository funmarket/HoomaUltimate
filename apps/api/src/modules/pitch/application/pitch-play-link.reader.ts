/**
 * Narrow Pitch-owned port: which Play game, if any, was opened on a reservation. Events owns the
 * link and implements this at bootstrap, so Pitch never reads Event tables or relations.
 */
export interface PitchPlayLink {
  readonly eventId: string;
  readonly status: string;
}

export interface PitchPlayLinkReader {
  /** The board only uses published OPEN links as pairing candidates. */
  findLinks(
    bookingIds: readonly string[],
    options?: { readonly openPublishedOnly: true },
  ): Promise<ReadonlyMap<string, PitchPlayLink>>;
}
