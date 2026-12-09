import type {
  EventPitchBookingReader,
  EventPlayablePitchBooking,
} from "../../events/application/event-pitch-booking.reader.js";
import { canFindPlayersFromPitchBooking } from "./pitch-play-handoff.policy.js";

export interface PitchBookingPlayRecord {
  readonly bookedByUserId: string;
  readonly status: "ACTIVE" | "CANCELLED" | "COMPLETED";
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly confirmedAt: Date | null;
  readonly quotedPriceMinor: number;
  readonly paymentStatus: "NOT_REQUIRED" | "UNPAID" | "PAID";
  readonly placeId: string;
}

export interface PitchBookingPlayRepository {
  findPlayRecord(bookingId: string): Promise<PitchBookingPlayRecord | null>;
}

/** Pitch-owned answer to Events' narrow "can this reservation host a game" question. */
export class PitchBookingPlayReader implements EventPitchBookingReader {
  constructor(private readonly repository: PitchBookingPlayRepository) {}

  async getPlayableBooking(
    bookingId: string,
    userId: string,
  ): Promise<EventPlayablePitchBooking | null> {
    const booking = await this.repository.findPlayRecord(bookingId);
    if (!booking || booking.bookedByUserId !== userId) return null;
    if (!canFindPlayersFromPitchBooking(booking, "CUSTOMER", new Date())) return null;
    return { placeId: booking.placeId, startsAt: booking.startsAt, endsAt: booking.endsAt };
  }
}
