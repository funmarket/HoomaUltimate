/** Venues decides who takes part in a booking; Whistle only asks. */
export interface VenueBookingWhistleAuthorizer {
  requireBookingWhistle(userId: string, bookingId: string, action: "read" | "post"): Promise<void>;
}
