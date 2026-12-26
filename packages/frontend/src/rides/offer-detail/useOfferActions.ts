import type { PublicRideOffer, RideOfferForOwner, RideParticipation } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../../context";
import type { createRideApi } from "../api";

export interface OfferFeedback {
  readonly setBusy: (busy: boolean) => void;
  readonly setMemberError: (message: string) => void;
  readonly setNotice: (message: string) => void;
}

const PARTICIPATION_NOTICE = {
  accept: "Participation accepted.",
  reject: "Participation rejected.",
  cancel: "Participation cancelled.",
  pickup: "Pickup confirmed.",
  "clear-pickup": "Pickup confirmation removed.",
  complete: "Your journey has ended.",
} as const;

const OFFER_NOTICE = {
  depart: "Departure confirmed.",
  "end-early": "Ride ended early.",
  complete: "Ride marked completed.",
} as const;

/** What the driver and an accepted passenger may do to an Offer and its seats. */
export function useOfferActions({
  api,
  offer,
  ownerOffer,
  offerId,
  feedback: { setBusy, setMemberError, setNotice },
  refresh,
}: {
  readonly api: ReturnType<typeof createRideApi>;
  readonly offer: PublicRideOffer | null;
  readonly ownerOffer: RideOfferForOwner | null;
  readonly offerId: string;
  readonly feedback: OfferFeedback;
  readonly refresh: () => void;
}) {
  const { protectedError } = useHoomaFrontend();

  async function run(work: () => Promise<unknown>, done: string, failed: string) {
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      await work();
      refresh();
      setNotice(done);
    } catch (reason) {
      setMemberError(protectedError(reason, failed));
    } finally {
      setBusy(false);
    }
  }

  // Before pickup the driver may confirm or cancel an open Offer. After pickup time only an Offer that
  // still carries an accepted seat stays open for that (the Worker expires the others).
  const driverCanActOnOpenOffer = Boolean(
    offer &&
    ownerOffer &&
    ["OPEN", "FULL"].includes(offer.status) &&
    (Date.parse(offer.departureAt) > Date.now() ||
      ownerOffer.participations.some((participation) => participation.status === "ACCEPTED")),
  );

  async function setParticipationStatus(
    participation: RideParticipation,
    action: keyof typeof PARTICIPATION_NOTICE,
  ) {
    if (
      action === "accept" &&
      (!offer ||
        offer.status !== "OPEN" ||
        Date.parse(offer.departureAt) <= Date.now() ||
        participation.seatCount > offer.availableSeats)
    )
      return;
    const send = {
      accept: api.acceptParticipation,
      reject: api.rejectParticipation,
      cancel: api.cancelParticipation,
      pickup: api.confirmPickup,
      "clear-pickup": api.clearPickup,
      complete: api.completeJourney,
    }[action];
    await run(
      () => send(offerId, participation.id),
      PARTICIPATION_NOTICE[action],
      "Unable to update participation",
    );
  }

  async function cancelOffer() {
    if (!driverCanActOnOpenOffer) return;
    await run(
      () => api.cancelOffer(offerId),
      "Ride offer cancelled.",
      "Unable to cancel Ride offer",
    );
  }

  async function changeOfferStatus(action: keyof typeof OFFER_NOTICE) {
    if (
      !offer ||
      (action === "depart" && !driverCanActOnOpenOffer) ||
      (action !== "depart" && (!ownerOffer || offer.status !== "DEPARTED"))
    )
      return;
    await run(
      () =>
        action === "depart"
          ? api.departOffer(offerId)
          : api.completeOffer(offerId, { early: action === "end-early" }),
      OFFER_NOTICE[action],
      "Unable to update Ride status",
    );
  }

  return { driverCanActOnOpenOffer, setParticipationStatus, cancelOffer, changeOfferStatus };
}
