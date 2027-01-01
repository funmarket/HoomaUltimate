/** Venues decides who takes part in a booking; Whistle only asks. */
export interface VenueBookingWhistleAuthorizer {
  /** Resolves who is told about a new message: the booker, or the venue's managers. */
  requireBookingWhistle(
    userId: string,
    bookingId: string,
    action: "read" | "post",
  ): Promise<readonly string[]>;
}
