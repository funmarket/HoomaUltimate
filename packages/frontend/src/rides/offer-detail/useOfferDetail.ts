import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  PublicRideOffer,
  PublicRideMapLocation,
  RideMeetingPoint,
  RideOfferForOwner,
  RideParticipation,
  RidePrivateLocation,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../../context";
import { useIdentityScope } from "../../identity-scope";
import { HoomaApiError } from "../../http";
import { createRideApi } from "../api";
import { readOfferDetail, isExpectedMeetingPointMiss } from "../ride-private";
import { errorMessage } from "../ride-view-model";
import {
  isCurrentRideDraftVersion,
  isCurrentRideOperation,
  startRideLifecycleRefresh,
} from "../ride-discovery-refresh";

export type OfferDetail = ReturnType<typeof useOfferDetail>;

/** One Offer as this viewer may read it, and every action its driver or passenger may take. */
export function useOfferDetail(offerId: string) {
  const { transport, protectedError, authenticationHref } = useHoomaFrontend();
  const accountId = useIdentityScope();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offer, setOffer] = useState<PublicRideOffer | null>(null);
  const [mapLocation, setMapLocation] = useState<PublicRideMapLocation | null>(null);
  const [ownerOffer, setOwnerOffer] = useState<RideOfferForOwner | null>(null);
  const [hasAuthorizedHistory, setHasAuthorizedHistory] = useState(false);
  const [canJoin, setCanJoin] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [myParticipation, setMyParticipation] = useState<RideParticipation | null>(null);
  const [passengerMeetingPoint, setPassengerMeetingPoint] = useState<RideMeetingPoint | null>(null);
  const [driverMeetingPoint, setDriverMeetingPoint] = useState<RideMeetingPoint | null>(null);
  const [privateOrigin, setPrivateOrigin] = useState<RidePrivateLocation | null>(null);
  const [seatCount, setSeatCount] = useState("1");
  // "" is the Ride destination; otherwise the sequence of a declared stop.
  const [dropoffSelection, setDropoffSelection] = useState<{
    readonly offerId: string;
    readonly accountId: string | null | undefined;
    readonly termsVersion: number;
    readonly sequence: string;
  } | null>(null);
  const [meetingParticipationId, setMeetingParticipationId] = useState("");
  const selectedMeetingParticipationId = useRef("");
  const offerContextId = useRef(offerId);
  const offerContextAccountId = useRef(accountId);
  const liveAccountId = useRef(accountId);
  liveAccountId.current = accountId;
  const privateOperationGeneration = useRef(0);
  const offerRefreshGeneration = useRef(0);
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
  const privateAuthorizationKey = useRef("");
  const driverDraftDirty = useRef(false);
  const passengerMeetingPointParticipationId = useRef("");
  const driverReadAllowed = useRef(false);
  const driverWriteAllowed = useRef(false);
  const [meetingLabel, setMeetingLabel] = useState("");
  const [meetingSelection, setMeetingSelection] = useState<RidePrivateLocation | null>(null);
  const meetingDraftVersion = useRef(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [memberError, setMemberError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [authorizedPhotoUrl, setAuthorizedPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    setDropoffSelection((current) =>
      current?.offerId === offerId &&
      current.accountId === accountId &&
      current.termsVersion === offer?.termsVersion
        ? current
        : null,
    );
  }, [accountId, offer?.termsVersion, offerId]);

  useEffect(() => startRideLifecycleRefresh(() => setRefreshToken((value) => value + 1)), []);

  useEffect(() => {
    if (!offer || !["OPEN", "FULL"].includes(offer.status)) return;
    const delay = Math.max(1, Date.parse(offer.departureAt) - Date.now());
    const timer = window.setTimeout(() => setRefreshToken((value) => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [offer?.departureAt, offer?.status]);

  useEffect(() => {
    if (!hasAuthorizedHistory || !offer?.hasVehiclePhoto) {
      setAuthorizedPhotoUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    void api
      .getAuthorizedOfferPhoto(offer.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setAuthorizedPhotoUrl(objectUrl);
      })
      .catch(() => {
        if (active) setAuthorizedPhotoUrl(null);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, hasAuthorizedHistory, offer?.hasVehiclePhoto, offer?.id, photoRevision]);

  useEffect(() => {
    let active = true;
    setMapLocation(null);
    void api
      .getOfferMapLocation(offerId)
      .then((location) => {
        if (active) setMapLocation(location);
      })
      .catch(() => {
        if (active) setMapLocation(null);
      });
    return () => {
      active = false;
    };
  }, [api, offerId, refreshToken]);

  useEffect(() => {
    let active = true;
    const requestedOfferId = offerId;
    const requestedAccountId = accountId;
    const refreshGeneration = ++offerRefreshGeneration.current;
    const isCurrentRefresh = () =>
      active &&
      requestedAccountId === liveAccountId.current &&
      requestedAccountId === offerContextAccountId.current &&
      isCurrentRideOperation(
        { resourceId: requestedOfferId, generation: refreshGeneration },
        { resourceId: offerContextId.current, generation: offerRefreshGeneration.current },
      );
    const firstLoadForContext =
      offerContextId.current !== offerId || offerContextAccountId.current !== accountId;
    if (firstLoadForContext) {
      offerContextId.current = offerId;
      offerContextAccountId.current = accountId;
      privateOperationGeneration.current++;
      bookingOperationGeneration.current++;
      privateAuthorizationKey.current = "";
      driverReadAllowed.current = false;
      driverWriteAllowed.current = false;
      driverDraftDirty.current = false;
      selectedMeetingParticipationId.current = "";
      setOffer(null);
      setOwnerOffer(null);
      setCanJoin(false);
      setSignedOut(false);
      setMyParticipation(null);
      setDropoffSelection(null);
      setSeatCount("1");
      setBusy(false);
      setHasAuthorizedHistory(false);
      passengerMeetingPointParticipationId.current = "";
      setPassengerMeetingPoint(null);
      setDriverMeetingPoint(null);
      setPrivateOrigin(null);
      setMeetingParticipationId("");
      setMeetingSelection(null);
      setMeetingLabel("");
      setLoading(true);
    } else if (!offer) {
      setLoading(true);
    }
    setError("");
    void readOfferDetail(api, offerId)
      .then(async ({ publicRead, ownerRead, historyRead, participationRead, originRead }) => {
        if (!isCurrentRefresh()) return;
        const publicOffer = publicRead.value;
        const privateOffer = ownerRead.value;
        const historicalOffer = historyRead.value;
        const restoredParticipation = participationRead.value;
        const visibleOffer = publicOffer ?? privateOffer ?? historicalOffer;
        const readError =
          [publicRead, ownerRead, historyRead, participationRead, originRead].find(
            (read) => read.error,
          )?.error ?? "";
        setCanJoin(Boolean(publicOffer && ownerRead.confirmed && participationRead.confirmed));
        setSignedOut(ownerRead.signedOut || participationRead.signedOut);
        if (!visibleOffer) {
          setOffer(null);
          setOwnerOffer(null);
          setMyParticipation(null);
          setPrivateOrigin(null);
          setHasAuthorizedHistory(false);
          setPassengerMeetingPoint(null);
          setDriverMeetingPoint(null);
          driverReadAllowed.current = false;
          driverWriteAllowed.current = false;
          privateOperationGeneration.current++;
          setError(readError || "Ride offer not found or unavailable");
          return;
        }
        const departureFuture = Date.parse(visibleOffer.departureAt) > Date.now();
        const activeStatus = ["OPEN", "FULL"].includes(visibleOffer.status);
        // Same rule as the API: an accepted seat keeps its private coordination while the Offer is
        // OPEN/FULL/DEPARTED, whatever the clock says. Only writing the meeting point needs a future pickup.
        const meetingReadEligible = activeStatus || visibleOffer.status === "DEPARTED";
        const accepted =
          privateOffer?.participations.filter(
            (participation) => participation.status === "ACCEPTED",
          ) ?? [];
        const previousSelection = selectedMeetingParticipationId.current;
        const selected = previousSelection
          ? (accepted.find((participation) => participation.id === previousSelection) ?? null)
          : (accepted[0] ?? null);
        const canDriverRead = Boolean(privateOffer && meetingReadEligible && selected);
        const canDriverWrite = Boolean(privateOffer && activeStatus && departureFuture && selected);
        const canPassengerRead = Boolean(
          restoredParticipation?.status === "ACCEPTED" && meetingReadEligible,
        );
        const authKey = [
          offerId,
          privateOffer ? "driver" : "viewer",
          canDriverRead ? (selected?.id ?? "") : "",
          canDriverWrite ? "write" : "read-only",
          canPassengerRead ? (restoredParticipation?.id ?? "") : "",
        ].join(":");
        if (authKey !== privateAuthorizationKey.current) {
          privateAuthorizationKey.current = authKey;
          privateOperationGeneration.current++;
        }
        driverReadAllowed.current = canDriverRead;
        driverWriteAllowed.current = canDriverWrite;
        const selectionChanged = selectedMeetingParticipationId.current !== (selected?.id ?? "");
        if (selectionChanged) {
          selectedMeetingParticipationId.current = selected?.id ?? "";
          driverDraftDirty.current = false;
          setMeetingSelection(null);
          setMeetingLabel("");
          setDriverMeetingPoint(null);
        }
        if (!canDriverRead) {
          selectedMeetingParticipationId.current = "";
          driverDraftDirty.current = false;
          setMeetingParticipationId("");
          setDriverMeetingPoint(null);
          setMeetingSelection(null);
          setMeetingLabel("");
        } else if (selected) {
          setMeetingParticipationId(selected.id);
        }
        if (!canPassengerRead) {
          passengerMeetingPointParticipationId.current = "";
          setPassengerMeetingPoint(null);
        } else if (restoredParticipation?.id !== passengerMeetingPointParticipationId.current) {
          passengerMeetingPointParticipationId.current = "";
          setPassengerMeetingPoint(null);
        }
        setOffer(visibleOffer);
        setOwnerOffer(privateOffer);
        setHasAuthorizedHistory(Boolean(privateOffer || historicalOffer || restoredParticipation));
        setMyParticipation(restoredParticipation);
        setPrivateOrigin(originRead.value ?? privateOffer?.originLocation ?? null);
        setError(readError);
        const privateReadGeneration = privateOperationGeneration.current;
        if (canPassengerRead && restoredParticipation) {
          try {
            const saved = await api.getMeetingPoint(restoredParticipation.id);
            if (!isCurrentRefresh() || privateReadGeneration !== privateOperationGeneration.current)
              return;
            passengerMeetingPointParticipationId.current = saved.participationId;
            setPassengerMeetingPoint(saved);
          } catch (reason) {
            if (!isCurrentRefresh() || privateReadGeneration !== privateOperationGeneration.current)
              return;
            passengerMeetingPointParticipationId.current = "";
            setPassengerMeetingPoint(null);
            if (!isExpectedMeetingPointMiss(reason))
              setError(errorMessage(reason, "Unable to restore your meeting point"));
          }
        }
      })
      .finally(() => {
        if (isCurrentRefresh()) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accountId, api, offerId, refreshToken]);

  useEffect(() => {
    if (!meetingParticipationId) {
      return;
    }
    if (!driverReadAllowed.current) return;
    let active = true;
    const requestedParticipationId = meetingParticipationId;
    const generation = privateOperationGeneration.current;
    const draftVersion = meetingDraftVersion.current;
    void api
      .getMeetingPoint(requestedParticipationId)
      .then((saved) => {
        if (
          !active ||
          generation !== privateOperationGeneration.current ||
          !driverReadAllowed.current ||
          selectedMeetingParticipationId.current !== requestedParticipationId
        )
          return;
        setDriverMeetingPoint(saved);
        if (!driverDraftDirty.current && draftVersion === meetingDraftVersion.current) {
          setMeetingLabel(saved.label);
          if (saved.latitude !== null && saved.longitude !== null) {
            setMeetingSelection({
              label: saved.label,
              latitude: saved.latitude,
              longitude: saved.longitude,
            });
          }
        }
      })
      .catch((reason) => {
        if (
          active &&
          generation === privateOperationGeneration.current &&
          selectedMeetingParticipationId.current === requestedParticipationId
        ) {
          setDriverMeetingPoint(null);
          if (!isExpectedMeetingPointMiss(reason))
            setError(errorMessage(reason, "Unable to restore this passenger’s meeting point"));
        }
      });
    return () => {
      active = false;
    };
  }, [api, meetingParticipationId, refreshToken]);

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
      setMyParticipation(participation);
      setNotice(
        "Ride participation requested. The driver must accept before exact meeting details are visible.",
      );
    } catch (reason) {
      if (!isCurrentRequest()) return;
      if (reason instanceof HoomaApiError && reason.code === "RIDE_OFFER_TERMS_CHANGED") {
        // The Ride changed after it was opened: show the new terms and let the passenger choose again.
        setDropoffSelection(null);
        setRefreshToken((value) => value + 1);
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

  async function setParticipationStatus(
    participation: RideParticipation,
    action: "accept" | "reject" | "cancel" | "pickup" | "clear-pickup" | "complete",
  ) {
    if (
      action === "accept" &&
      (!offer ||
        offer.status !== "OPEN" ||
        Date.parse(offer.departureAt) <= Date.now() ||
        participation.seatCount > offer.availableSeats)
    )
      return;
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      if (action === "accept") await api.acceptParticipation(offerId, participation.id);
      if (action === "reject") await api.rejectParticipation(offerId, participation.id);
      if (action === "cancel") await api.cancelParticipation(offerId, participation.id);
      if (action === "pickup") await api.confirmPickup(offerId, participation.id);
      if (action === "clear-pickup") await api.clearPickup(offerId, participation.id);
      if (action === "complete") await api.completeJourney(offerId, participation.id);
      setRefreshToken((value) => value + 1);
      setNotice(
        action === "pickup"
          ? "Pickup confirmed."
          : action === "clear-pickup"
            ? "Pickup confirmation removed."
            : action === "complete"
              ? "Your journey has ended."
              : `Participation ${action === "accept" ? "accepted" : action === "reject" ? "rejected" : "cancelled"}.`,
      );
    } catch (reason) {
      setMemberError(protectedError(reason, "Unable to update participation"));
    } finally {
      setBusy(false);
    }
  }

  async function saveMeetingPoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !offer ||
      !["OPEN", "FULL"].includes(offer.status) ||
      Date.parse(offer.departureAt) <= Date.now() ||
      !acceptedParticipations.some(
        (participation) => participation.id === meetingParticipationId,
      ) ||
      !meetingParticipationId ||
      !driverWriteAllowed.current ||
      selectedMeetingParticipationId.current !== meetingParticipationId
    )
      return;
    const savedForParticipationId = meetingParticipationId;
    const savedForOfferId = offerId;
    const generation = privateOperationGeneration.current;
    const submittedDraftVersion = meetingDraftVersion.current;
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      const saved = await api.setMeetingPoint(offerId, meetingParticipationId, {
        label: meetingSelection?.label ?? meetingLabel.trim(),
        latitude: meetingSelection?.latitude ?? null,
        longitude: meetingSelection?.longitude ?? null,
      });
      if (
        offerContextId.current === savedForOfferId &&
        generation === privateOperationGeneration.current &&
        driverWriteAllowed.current &&
        selectedMeetingParticipationId.current === savedForParticipationId
      ) {
        if (isCurrentRideDraftVersion(submittedDraftVersion, meetingDraftVersion.current)) {
          driverDraftDirty.current = false;
        }
        setDriverMeetingPoint(saved);
        setNotice("Exact meeting point saved for authorized Ride parties.");
      }
    } catch (reason) {
      setMemberError(protectedError(reason, "Unable to save meeting point"));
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

  async function cancelOffer() {
    if (!driverCanActOnOpenOffer) return;
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      await api.cancelOffer(offerId);
      setRefreshToken((value) => value + 1);
      setNotice("Ride offer cancelled.");
    } catch (reason) {
      setMemberError(protectedError(reason, "Unable to cancel Ride offer"));
    } finally {
      setBusy(false);
    }
  }

  async function changeOfferStatus(action: "depart" | "complete" | "end-early") {
    if (
      !offer ||
      (action === "depart" && !driverCanActOnOpenOffer) ||
      (action !== "depart" && (!ownerOffer || offer.status !== "DEPARTED"))
    )
      return;
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      if (action === "depart") await api.departOffer(offerId);
      else await api.completeOffer(offerId, { early: action === "end-early" });
      setRefreshToken((value) => value + 1);
      setNotice(
        action === "depart"
          ? "Departure confirmed."
          : action === "end-early"
            ? "Ride ended early."
            : "Ride marked completed.",
      );
    } catch (reason) {
      setMemberError(protectedError(reason, "Unable to update Ride status"));
    } finally {
      setBusy(false);
    }
  }

  const acceptedParticipations =
    ownerOffer?.participations.filter((participation) => participation.status === "ACCEPTED") ?? [];
  /** Before pickup time: the Offer still takes bookings, a photo and a changed meeting point. */
  const beforeDeparture =
    offer !== null &&
    ["OPEN", "FULL"].includes(offer.status) &&
    Date.parse(offer.departureAt) > Date.now();
  const canEditMeetingPoint = Boolean(
    beforeDeparture &&
    driverWriteAllowed.current &&
    meetingParticipationId &&
    acceptedParticipations.some((participation) => participation.id === meetingParticipationId),
  );

  function chooseMeetingPassenger(participationId: string) {
    meetingDraftVersion.current++;
    privateOperationGeneration.current++;
    driverDraftDirty.current = false;
    selectedMeetingParticipationId.current = participationId;
    setMeetingParticipationId(participationId);
    setDriverMeetingPoint(null);
    setMeetingSelection(null);
    setMeetingLabel("");
  }

  function chooseMeetingLocation(location: RidePrivateLocation | null) {
    meetingDraftVersion.current++;
    driverDraftDirty.current = true;
    setMeetingSelection(location);
    setMeetingLabel(location?.label ?? "");
  }

  function changeVehiclePhoto(hasPhoto: boolean) {
    setOffer((current) => (current ? { ...current, hasVehiclePhoto: hasPhoto } : current));
    setPhotoRevision((value) => value + 1);
  }

  return {
    accountId,
    offer,
    ownerOffer,
    loading,
    busy,
    error,
    notice,
    memberError,
    retry: () => setRefreshToken((value) => value + 1),
    beforeDeparture,
    vehiclePhotoUrl:
      offer && offer.hasVehiclePhoto
        ? hasAuthorizedHistory
          ? authorizedPhotoUrl
          : `${api.offerPhotoUrl(offer.id)}?v=${photoRevision}`
        : null,
    changeVehiclePhoto,
    privateOrigin,
    mapLocation,
    mapPreviewUrl: api.offerMapPreviewUrl(offerId),
    driverCanActOnOpenOffer,
    changeOfferStatus,
    cancelOffer,
    setParticipationStatus,
    meetingPoint: {
      passengers: acceptedParticipations,
      participationId: meetingParticipationId,
      choosePassenger: chooseMeetingPassenger,
      location: meetingSelection,
      chooseLocation: chooseMeetingLocation,
      saved: driverMeetingPoint,
      editable: canEditMeetingPoint,
      save: saveMeetingPoint,
    },
    passenger: {
      participation: myParticipation,
      meetingPoint: passengerMeetingPoint,
      canJoin,
      signedOut,
      signInHref: authenticationHref(`/rides/offers/${encodeURIComponent(offerId)}`),
      seatCount,
      setSeatCount,
      dropoff,
      selectDropoff,
      requestSeat,
    },
  };
}
