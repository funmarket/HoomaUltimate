import type { PrismaClient } from "@hooma/database";
import type {
  PitchPlayLink,
  PitchPlayLinkReader,
} from "../../pitch/application/pitch-play-link.reader.js";

/** Events owns Event.pitchBookingId; this answers Pitch's narrow read port from it. */
export class PrismaEventPitchLinkReader implements PitchPlayLinkReader {
  constructor(private readonly db: PrismaClient) {}

  async findLinks(
    bookingIds: readonly string[],
    options?: { readonly openPublishedOnly: true },
  ): Promise<ReadonlyMap<string, PitchPlayLink>> {
    if (bookingIds.length === 0) return new Map();
    const rows = await this.db.event.findMany({
      where: {
        pitchBookingId: { in: [...bookingIds] },
        ...(options?.openPublishedOnly
          ? { type: "PLAY", status: "PUBLISHED", playDetails: { is: { visibility: "OPEN" } } }
          : {}),
      },
      select: { id: true, status: true, pitchBookingId: true },
    });
    return new Map(
      rows.flatMap((row) =>
        row.pitchBookingId
          ? [[row.pitchBookingId, { eventId: row.id, status: row.status }] as const]
          : [],
      ),
    );
  }
}
