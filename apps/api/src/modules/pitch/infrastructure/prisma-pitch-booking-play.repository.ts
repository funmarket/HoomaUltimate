import type { PrismaClient } from "@hooma/database";
import type {
  PitchBookingPlayRecord,
  PitchBookingPlayRepository,
} from "../application/pitch-booking-play.reader.js";

export class PrismaPitchBookingPlayRepository implements PitchBookingPlayRepository {
  constructor(private readonly db: PrismaClient) {}

  async findPlayRecord(bookingId: string): Promise<PitchBookingPlayRecord | null> {
    const row = await this.db.pitchBooking.findUnique({
      where: { id: bookingId },
      select: {
        bookedByUserId: true,
        status: true,
        startsAt: true,
        endsAt: true,
        confirmedAt: true,
        quotedPriceMinor: true,
        paymentStatus: true,
        resource: { select: { pitchCapability: { select: { placeId: true } } } },
      },
    });
    if (!row) return null;
    const { resource, ...booking } = row;
    return { ...booking, placeId: resource.pitchCapability.placeId };
  }
}
