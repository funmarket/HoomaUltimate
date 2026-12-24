import type { PrismaClient } from "@hooma/database";

/** A seat whose passenger is, or was, on the Ride. */
export const RIDING = ["ACCEPTED", "COMPLETED"] as const;

/** A passenger's choice to share their number with the driver of their seat. */
export async function setSeatPhoneShared(
  db: PrismaClient,
  rideOfferId: string,
  passengerUserId: string,
  at: Date | null,
): Promise<boolean> {
  const { count } = await db.rideParticipation.updateMany({
    where: { rideOfferId, passengerUserId, status: { in: [...RIDING] } },
    data: { passengerPhoneSharedAt: at },
  });
  return count === 1;
}

/** A requester's choice to share their number with the driver they selected. */
export async function setResponsePhoneShared(
  db: PrismaClient,
  rideRequestId: string,
  requesterUserId: string,
  at: Date | null,
): Promise<boolean> {
  const { count } = await db.rideRequestDriverResponse.updateMany({
    where: { rideRequestId, status: "ACCEPTED", rideRequest: { requesterUserId } },
    data: { passengerPhoneSharedAt: at },
  });
  return count === 1;
}
