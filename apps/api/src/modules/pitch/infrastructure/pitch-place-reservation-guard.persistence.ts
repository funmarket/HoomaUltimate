import { Prisma } from "@hooma/database";
import type { PlaceReservationGuard } from "../../places/boundary/place-reservation-guard.js";

/**
 * Pitch's implementation of the Places reservation guard. It takes the same per-field row locks
 * as booking creation (in id order, after the caller's Place lock, matching the owner-mutation
 * order), so a booking either commits before the check and is seen, or waits and then reads the
 * archived Place or changed time zone. Only ACTIVE bookings that have not ended count.
 */
export const pitchPlaceReservationGuard: PlaceReservationGuard = {
  async lockAndHasUnendedReservations(tx, placeId) {
    await tx.$queryRaw(Prisma.sql`
      SELECT r."id"
      FROM "PitchResource" r
      JOIN "PlaceCapability" c ON c."id" = r."pitchCapabilityId"
      WHERE c."placeId" = ${placeId} AND c."kind" = 'PITCH'
      ORDER BY r."id"
      FOR UPDATE OF r
    `);
    const unended = await tx.pitchBooking.count({
      where: {
        status: "ACTIVE",
        endsAt: { gt: new Date() },
        resource: { pitchCapability: { placeId, kind: "PITCH" } },
      },
    });
    return unended > 0;
  },
};
