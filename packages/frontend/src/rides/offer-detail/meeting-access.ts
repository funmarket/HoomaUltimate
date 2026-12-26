import type { PublicRideOffer, RideOfferForOwner, RideParticipation } from "@hooma/contracts/rides";

/** Which accepted seat the meeting point is about, and who may read or write it now. */
export function readMeetingAccess({
  offer,
  ownerOffer,
  participation,
  previousSelection,
}: {
  readonly offer: PublicRideOffer;
  readonly ownerOffer: RideOfferForOwner | null;
  readonly participation: RideParticipation | null;
  readonly previousSelection: string;
}) {
  const departureFuture = Date.parse(offer.departureAt) > Date.now();
  const activeStatus = ["OPEN", "FULL"].includes(offer.status);
  // Same rule as the API: an accepted seat keeps its private coordination while the Offer is
  // OPEN/FULL/DEPARTED, whatever the clock says. Only writing the meeting point needs a future pickup.
  const readable = activeStatus || offer.status === "DEPARTED";
  const accepted = ownerOffer?.participations.filter((seat) => seat.status === "ACCEPTED") ?? [];
  const selected = previousSelection
    ? (accepted.find((seat) => seat.id === previousSelection) ?? null)
    : (accepted[0] ?? null);
  return {
    selected,
    canDriverRead: Boolean(ownerOffer && readable && selected),
    canDriverWrite: Boolean(ownerOffer && activeStatus && departureFuture && selected),
    canPassengerRead: Boolean(participation?.status === "ACCEPTED" && readable),
  };
}
