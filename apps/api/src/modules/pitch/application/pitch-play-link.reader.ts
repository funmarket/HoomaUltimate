/**
 * Narrow Pitch-owned port: which Play game, if any, was opened on a reservation. Events owns the
 * link and implements this at bootstrap, so Pitch never reads Event tables or relations.
 */
export interface PitchPlayLink {
  readonly eventId: string;
  readonly status: string;
}

export interface PitchPlayLinkReader {
  findLinks(bookingIds: readonly string[]): Promise<ReadonlyMap<string, PitchPlayLink>>;
}
