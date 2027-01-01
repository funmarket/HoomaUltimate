import { Prisma } from "@hooma/database";

/** Bookings that occupy a place: confirmed ones, and requests the venue can still answer. */
export function holdingVenueBooking(now: Date): Prisma.VenueBookingWhereInput {
  return { OR: [{ status: "CONFIRMED" }, { status: "PENDING", expiresAt: { gt: now } }] };
}

/** One member's venue submissions run one after another, so retries and limits see every write. */
export async function lockVenueMember(tx: Prisma.TransactionClient, userId: string) {
  const key = JSON.stringify(["venue-member", userId]);
  await tx.$queryRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text AS "locked"`,
  );
}
