import { useEffect, useRef, useState, type FormEvent } from "react";
import type { PublicRideOffer, RideParticipation } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../../context";
import { HoomaApiError } from "../../http";
import type { createRideApi } from "../api";
import type { OfferFeedback } from "./useOfferActions";

/** A passenger's seat request: how many seats, where they get off, and sending it once. */
export function useSeatRequest({
  api,
  offer,
  offerId,
  accountId,
  canJoin,
  feedback: { setBusy, setMemberError, setNotice },
  refresh,
  onRequested,
}: {
  readonly api: ReturnType<typeof createRideApi>;
  readonly offer: PublicRideOffer | null;
  readonly offerId: string;
  readonly accountId: string | null | undefined;
  readonly canJoin: boolean;
  readonly feedback: OfferFeedback;
  readonly refresh: () => void;
  readonly onRequested: (participation: RideParticipation) => void;
}) {
  const { protectedError } = useHoomaFrontend();
  const [seatCount, setSeatCount] = useState("1");
  // "" is the Ride destination; otherwise the sequence of a declared stop.
  const [dropoffSelection, setDropoffSelection] = useState<{
    readonly offerId: string;
    readonly accountId: string | null | undefined;
    readonly termsVersion: number;
    readonly sequence: string;
  } | null>(null);
  const bookingOperationGeneration = useRef(0);
  const bookingScope = `${offerId}:${accountId ?? "anonymous"}:${offer?.id === offerId ? offer.termsVersion : "loading"}`;
  const bookingScopeRef = useRef(bookingScope);
  if (bookingScopeRef.current !== bookingScope) {
    bookingScopeRef.current = bookingScope;
    bookingOperationGeneration.current++;
  }
  const dropoff =
    offer?.id === offerId &&
    dropoffSelection?.offerId === offerId &&
    dropoffSelection.accountId === accountId &&
    dropoffSelection.termsVersion === offer.termsVersion
      ? dropoffSelection.sequence
      : "";

  useEffect(() => setSeatCount("1"), [accountId, offerId]);

  useEffect(() => {
    setDropoffSelection((current) =>
      current?.offerId === offerId &&
      current.accountId === accountId &&
      current.termsVersion === offer?.termsVersion
        ? current
        : null,
    );
  }, [accountId, offer?.termsVersion, offerId]);

  async function requestSeat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !offer ||
      !canJoin ||
      offer.status !== "OPEN" ||
      Date.parse(offer.departureAt) <= Date.now() ||
      !Number.isInteger(Number(seatCount)) ||
      Number(seatCount) < 1 ||
      Number(seatCount) > offer.availableSeats
    )
      return;
    const requestScope = bookingScopeRef.current;
    const requestGeneration = ++bookingOperationGeneration.current;
    const isCurrentRequest = () =>
      bookingScopeRef.current === requestScope &&
      bookingOperationGeneration.current === requestGeneration;
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      const participation = await api.requestParticipation(offerId, {
        seatCount: Number(seatCount),
        termsVersion: offer.termsVersion,
        ...(dropoff !== "" ? { dropoffSequence: Number(dropoff) } : {}),
      });
      if (!isCurrentRequest()) return;
      onRequested(participation);
      setNotice(
        "Ride participation requested. The driver must accept before exact meeting details are visible.",
      );
    } catch (reason) {
      if (!isCurrentRequest()) return;
      if (reason instanceof HoomaApiError && reason.code === "RIDE_OFFER_TERMS_CHANGED") {
        // The Ride changed after it was opened: show the new terms and let the passenger choose again.
        setDropoffSelection(null);
        refresh();
      }
      setMemberError(protectedError(reason, "Unable to request this Ride"));
    } finally {
      if (isCurrentRequest()) setBusy(false);
    }
  }

  function selectDropoff(sequence: string) {
    if (!offer || offer.id !== offerId || sequence === "") {
      setDropoffSelection(null);
      return;
    }
    setDropoffSelection({ offerId, accountId, termsVersion: offer.termsVersion, sequence });
  }

  return { seatCount, setSeatCount, dropoff, selectDropoff, requestSeat };
}
