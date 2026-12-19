import { Prisma } from "@hooma/database";
import type {
  RideOfferStatus,
  RideParticipationCancelReason,
  RideParticipationStatus,
} from "@hooma/contracts/rides";

export async function lockRideOffer(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
): Promise<{
  readonly id: string;
  readonly driverUserId: string;
  readonly status: RideOfferStatus;
  readonly totalSeats: number;
  readonly departureAt: Date;
  readonly departedAt: Date | null;
} | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      driverUserId: string;
      status: RideOfferStatus;
      totalSeats: number;
      departureAt: Date;
      departedAt: Date | null;
    }>
  >(
    Prisma.sql`SELECT id, "driverUserId" AS "driverUserId", status, "totalSeats" AS "totalSeats", "departureAt" AS "departureAt", "departedAt" AS "departedAt" FROM "RideOffer" WHERE id = ${rideOfferId} FOR UPDATE`,
  );

  return rows[0] ?? null;
}

export async function acceptedSeatCount(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  excludingParticipationId?: string,
): Promise<number> {
  const aggregate = await tx.rideParticipation.aggregate({
    where: {
      rideOfferId,
      status: "ACCEPTED",
      ...(excludingParticipationId ? { id: { not: excludingParticipationId } } : {}),
    },
    _sum: { seatCount: true },
  });

  return aggregate._sum.seatCount ?? 0;
}

export async function refreshRideOfferCapacityStatus(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
): Promise<void> {
  const offer = await tx.rideOffer.findUniqueOrThrow({
    where: { id: rideOfferId },
    select: { status: true, totalSeats: true },
  });
  if (!["OPEN", "FULL"].includes(offer.status)) return;

  const acceptedSeats = await acceptedSeatCount(tx, rideOfferId);
  const status: RideOfferStatus = acceptedSeats >= offer.totalSeats ? "FULL" : "OPEN";
  if (status !== offer.status) {
    await tx.rideOffer.update({ where: { id: rideOfferId }, data: { status } });
  }
}

export function participationStatusData(
  status: RideParticipationStatus,
  now: Date,
  cancelReason: RideParticipationCancelReason | null = null,
) {
  if (status === "ACCEPTED") {
    return { status, respondedAt: now, cancelledAt: null, cancelReason: null, completedAt: null };
  }

  if (status === "REJECTED") return { status, respondedAt: now };

  if (status === "CANCELLED") return { status, cancelledAt: now, cancelReason };

  if (status === "COMPLETED") return { status, completedAt: now };

  return { status };
}
