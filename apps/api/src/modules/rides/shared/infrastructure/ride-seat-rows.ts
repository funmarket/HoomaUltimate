import type { RideParticipation } from "@hooma/contracts/rides";
import { Prisma } from "@hooma/database";

/** One seat as its Offer's driver and its passenger both read it. */
export const rideParticipationSelect = Prisma.validator<Prisma.RideParticipationSelect>()({
  id: true,
  rideOfferId: true,
  passengerUserId: true,
  seatCount: true,
  status: true,
  requestedAt: true,
  respondedAt: true,
  cancelledAt: true,
  cancelReason: true,
  completedAt: true,
  driverConfirmedPickupAt: true,
  passengerConfirmedPickupAt: true,
  dropoffLabel: true,
  dropoffLatitude: true,
  dropoffLongitude: true,
  agreedTermsVersion: true,
});

type RideParticipationRow = Prisma.RideParticipationGetPayload<{
  select: typeof rideParticipationSelect;
}>;

export function serializeRideParticipation(row: RideParticipationRow): RideParticipation {
  return {
    id: row.id,
    rideOfferId: row.rideOfferId,
    passengerUserId: row.passengerUserId,
    seatCount: row.seatCount,
    status: row.status,
    requestedAt: row.requestedAt.toISOString(),
    respondedAt: row.respondedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    completedAt: row.completedAt?.toISOString() ?? null,
    driverConfirmedPickupAt: row.driverConfirmedPickupAt?.toISOString() ?? null,
    passengerConfirmedPickupAt: row.passengerConfirmedPickupAt?.toISOString() ?? null,
    dropoff: row.dropoffLabel ? { label: row.dropoffLabel } : null,
  };
}
