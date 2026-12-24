/**
 * Narrow Events-owned port: the one fact Events needs from Pitch before it links a PLAY game to a
 * reservation. Pitch provides the implementation at bootstrap; Events never reads Pitch tables.
 */
export interface EventPlayablePitchBooking {
  readonly placeId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
}

export interface EventPitchBookingReader {
  /** The caller's own confirmed, upcoming, unlinked reservation, or null when it cannot host a game. */
  getPlayableBooking(bookingId: string, userId: string): Promise<EventPlayablePitchBooking | null>;
}
