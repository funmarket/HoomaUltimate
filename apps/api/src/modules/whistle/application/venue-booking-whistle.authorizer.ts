import type { Prisma } from "@hooma/database";

/** Venues decides who takes part in a booking; Whistle only asks. */
export interface VenueBookingWhistleAuthorizer {
  /** Refuses anyone who may not read, or post to, this booking's Whistle. */
  requireBookingWhistle(userId: string, bookingId: string, action: "read" | "post"): Promise<void>;
  /**
   * Called inside the transaction that saves a message: locks the booking's venue, checks the
   * sender and the booking again, and resolves who is told.
   */
  bookingWhistleRecipients(
    tx: Prisma.TransactionClient,
    userId: string,
    bookingId: string,
  ): Promise<readonly string[]>;
}
