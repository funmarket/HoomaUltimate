import { RideError } from "../../shared/domain/ride-error.js";
import type { RideOfferRepository } from "./ride-offer.repository.js";

/** The single owner check for Offer management; the Offer repository decides ownership. */
export async function requireRideOfferOwner(
  offers: Pick<RideOfferRepository, "getForOwner">,
  driverUserId: string,
  rideOfferId: string,
) {
  const offer = await offers.getForOwner(rideOfferId, driverUserId);
  if (!offer) {
    throw new RideError("RIDE_OFFER_MANAGE_FORBIDDEN", "Ride offer owner access required");
  }
  return offer;
}
