import { AppError } from "../../../http/errors/app-error.js";
import type { VenuesService } from "../application/venues.service.js";
import { VenueError } from "../domain/venue-error.js";

/** Whistle answers over HTTP, so a Venues refusal keeps its own status there. */
export function venueBookingWhistleAccess(
  venues: Pick<VenuesService, "requireBookingWhistle" | "bookingWhistleRecipients">,
) {
  const answer = async <T>(run: Promise<T>) => {
    try {
      return await run;
    } catch (error) {
      if (error instanceof VenueError)
        throw new AppError(error.statusCode, error.code, error.message);
      throw error;
    }
  };
  return {
    requireBookingWhistle: (userId: string, bookingId: string, action: "read" | "post") =>
      answer(venues.requireBookingWhistle(userId, bookingId, action)),
    bookingWhistleRecipients: (...input: Parameters<VenuesService["bookingWhistleRecipients"]>) =>
      answer(venues.bookingWhistleRecipients(...input)),
  };
}
