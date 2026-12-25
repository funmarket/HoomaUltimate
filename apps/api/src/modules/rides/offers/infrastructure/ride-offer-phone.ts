import type { PrismaClient } from "@hooma/database";

/** The driver's choice to show their number on one Offer. False when it is not their Offer. */
export async function setOfferPhoneShown(
  db: PrismaClient,
  rideOfferId: string,
  driverUserId: string,
  show: boolean,
): Promise<boolean> {
  const { count } = await db.rideOffer.updateMany({
    where: { id: rideOfferId, driverUserId },
    data: { showPhone: show },
  });
  return count === 1;
}
