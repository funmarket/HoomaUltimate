import { Link } from "react-router-dom";
import { RideOfferCommunitySharing } from "./RideCommunityChoices";
import { RideVenueDirections } from "./RideVenueDirections";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  PublicRideOffer,
  PublicRideMapLocation,
  RideMeetingPoint,
  RideOfferForOwner,
  RideParticipation,
  RidePrivateLocation,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { HoomaApiError } from "../http";
import { createRideApi } from "./api";
import { RideContacts } from "./RideContacts";
import { readOfferDetail, isExpectedMeetingPointMiss } from "./ride-private";
import { RideParticipationWhistleBoard } from "../whistle/HoomaWhistleBoard";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { destinationLabel, errorMessage, formatRideTime, passengerLabel } from "./ride-view-model";
import { RideVehiclePhotoPanel } from "./RideVehiclePhotoPanel";
import { RideOfferLocationMap } from "./RideOfferLocationMap";
import { RideMeetingPointDirections } from "./RideMeetingPointDirections";
import { RidePlannedRoute } from "./RidePlannedRoute";
import { RideCoordinationCard, RideCoordinationMeetingPoint } from "./RideCoordinationCard";
import { RidePrivateMeetingPointMap } from "./RidePrivateMeetingPointMap";
import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";
import {
  isCurrentRideDraftVersion,
  isCurrentRideOperation,
  startRideLifecycleRefresh,
} from "./ride-discovery-refresh";

/**
 * Why an Offer is no longer publicly bookable, from the status already loaded: wording only. An OPEN or
 * FULL Offer here is past its pickup time; a DEPARTED one is underway and keeps its private coordination.
 */
function closedOfferNotice(status: string): string {
  if (status === "DEPARTED") return "Ride underway. New bookings are closed.";
  if (status === "OPEN" || status === "FULL") return "New bookings are closed.";
  return "This Ride is closed. Authorized history remains available.";
}

export function RideOfferDetailPage({ offerId }: { readonly offerId: string }) {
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

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading Ride offer...</p>
      </div>
    );
  const readFailure = error ? (
    <div className="ride-state panel error" role="alert">
      <p>{error}</p>
      <button
        className="ride-button"
        type="button"
        onClick={() => setRefreshToken((value) => value + 1)}
      >
        Retry
      </button>
    </div>
  ) : null;
  if (!offer)
    return (
      <div className="hooma-lane--content">
        {readFailure ?? <p className="ride-state panel">Ride offer not found.</p>}
      </div>
    );

  const acceptedParticipations =
    ownerOffer?.participations.filter((participation) => participation.status === "ACCEPTED") ?? [];
  const activeBeforeCutoff =
    ["OPEN", "FULL"].includes(offer.status) && Date.parse(offer.departureAt) > Date.now();
  const canEditMeetingPoint = Boolean(
    activeBeforeCutoff &&
    driverWriteAllowed.current &&
    meetingParticipationId &&
    acceptedParticipations.some((participation) => participation.id === meetingParticipationId),
  );

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-detail">
        {readFailure}
        <RideContacts
          kind="offers"
          rideId={offerId}
          refreshKey={`${offer.status}:${myParticipation?.status ?? ""}`}
        />
        <article className="ride-detail-card panel">
          <div className="ride-detail-card__photo">
            {offer.hasVehiclePhoto ? (
              <img
                src={
                  hasAuthorizedHistory
                    ? (authorizedPhotoUrl ?? undefined)
                    : `${api.offerPhotoUrl(offer.id)}?v=${photoRevision}`
                }
                alt=""
              />
            ) : (
              <span>RIDE</span>
            )}
          </div>
          <div>
            <p className="eyebrow">{offer.status}</p>
            <h1>{destinationLabel(offer.destination)}</h1>
            <p>{formatRideTime(offer.departureAt)}</p>
            <p>
              From {offer.originAreaLabel} - {offer.availableSeats}/{offer.totalSeats} seats open
            </p>
            {[offer.vehicleColor, offer.vehicleMake, offer.vehicleModel].filter(Boolean).length ? (
              <p className="muted">
                {[offer.vehicleColor, offer.vehicleMake, offer.vehicleModel]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            ) : null}
            <RideCompensationBadge terms={offer.compensationTerms} />
            {offer.note ? <p>{offer.note}</p> : null}
          </div>
        </article>

        {privateOrigin ? (
          <p className="ride-state panel">Private exact origin: {privateOrigin.label}</p>
        ) : null}

        {["OPEN", "FULL"].includes(offer.status) && Date.parse(offer.departureAt) > Date.now() ? (
          <figure className="ride-map-preview panel">
            <RideOfferLocationMap
              label={destinationLabel(offer.destination)}
              location={mapLocation}
              fallbackUrl={api.offerMapPreviewUrl(offer.id)}
            />
            <figcaption>
              <p className="eyebrow">PUBLIC MAP PREVIEW</p>
              <p className="muted">
                Approximate destination only. Exact meeting points stay private.
              </p>
            </figcaption>
            <RideVenueDirections target={{ kind: "offer", id: offer.id }} />
          </figure>
        ) : (
          <p className="ride-state panel">{closedOfferNotice(offer.status)}</p>
        )}

        {notice ? <p className="ride-state panel success">{notice}</p> : null}
        {memberError ? <p className="ride-state panel error">{memberError}</p> : null}

        {ownerOffer ? (
          <section className="ride-owner panel">
            <div>
              <p className="eyebrow">DRIVER CONTROLS</p>
              <h2>Manage this Ride</h2>
            </div>
            {["OPEN", "FULL", "DEPARTED"].includes(offer.status) ? (
              <RidePlannedRoute
                offerId={offer.id}
                journeyKey={JSON.stringify([
                  offer.status,
                  offer.departureAt,
                  offer.destination,
                  ownerOffer.originLocation ?? null,
                  ownerOffer.customDestinationLocation ?? null,
                ])}
              />
            ) : null}
            {["OPEN", "FULL"].includes(offer.status) &&
            Date.parse(offer.departureAt) > Date.now() ? (
              <RideVehiclePhotoPanel
                offerId={offer.id}
                hasVehiclePhoto={offer.hasVehiclePhoto}
                onPhotoChange={(hasPhoto) => {
                  setOffer((current) =>
                    current ? { ...current, hasVehiclePhoto: hasPhoto } : current,
                  );
                  setPhotoRevision((value) => value + 1);
                }}
              />
            ) : null}
            {["OPEN", "FULL"].includes(offer.status) &&
            Date.parse(offer.departureAt) > Date.now() ? (
              <RideOfferCommunitySharing key={`${accountId}:${offerId}`} offerId={offerId} />
            ) : null}
            {driverCanActOnOpenOffer ? (
              <div className="ride-actions">
                <button
                  className="ride-button ride-button--primary"
                  type="button"
                  disabled={busy}
                  onClick={() => void changeOfferStatus("depart")}
                >
                  Confirm departure
                </button>
                <button
                  className="ride-button"
                  type="button"
                  disabled={busy}
                  data-light-action="danger"
                  onClick={() => void cancelOffer()}
                >
                  Cancel Ride offer
                </button>
              </div>
            ) : offer.status === "DEPARTED" ? (
              <div className="ride-actions">
                <button
                  className="ride-button ride-button--primary"
                  type="button"
                  disabled={busy}
                  onClick={() => void changeOfferStatus("complete")}
                >
                  Mark Ride completed
                </button>
                <button
                  className="ride-button"
                  type="button"
                  disabled={busy}
                  data-light-action="danger"
                  onClick={() => void changeOfferStatus("end-early")}
                >
                  End ride early
                </button>
              </div>
            ) : offer.status === "COMPLETED" && ownerOffer.endedEarlyAt ? (
              <p className="ride-state">This ride was ended early.</p>
            ) : null}
            <div className="ride-participations">
              <h3>Participation requests</h3>
              {ownerOffer.participations.map((participation) => (
                <article className="ride-participation" key={participation.id}>
                  <div>
                    <strong>{participation.status}</strong>
                    <span>
                      {passengerLabel(participation)} - {participation.seatCount} seat
                      {participation.seatCount === 1 ? "" : "s"} ·{" "}
                      {agreedDropoffText(participation)}
                    </span>
                  </div>
                  <div className="ride-actions">
                    {participation.status === "REQUESTED" ? (
                      <>
                        {offer.status === "OPEN" &&
                        Date.parse(offer.departureAt) > Date.now() &&
                        participation.seatCount <= offer.availableSeats ? (
                          <button
                            className="ride-button ride-button--primary"
                            type="button"
                            disabled={busy}
                            onClick={() => void setParticipationStatus(participation, "accept")}
                          >
                            Accept
                          </button>
                        ) : null}
                        <button
                          className="ride-button"
                          type="button"
                          disabled={busy}
                          onClick={() => void setParticipationStatus(participation, "reject")}
                        >
                          Reject
                        </button>
                      </>
                    ) : participation.status === "ACCEPTED" ? (
                      <>
                        <button
                          className="ride-button"
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void setParticipationStatus(
                              participation,
                              participation.driverConfirmedPickupAt ? "clear-pickup" : "pickup",
                            )
                          }
                        >
                          {participation.driverConfirmedPickupAt ? "Undo picked up" : "Picked up"}
                        </button>
                        <button
                          className="ride-button"
                          type="button"
                          disabled={busy}
                          data-light-action="danger"
                          onClick={() => void setParticipationStatus(participation, "cancel")}
                        >
                          Remove
                        </button>
                      </>
                    ) : null}
                  </div>
                  {participation.status === "ACCEPTED" ? (
                    <RideCoordinationCard
                      product="Share a Seat"
                      viewer="Driver"
                      statusLabel="Accepted"
                      timeLabel="Pickup time"
                      time={ownerOffer.departureAt}
                      counterpartLabel="Passenger"
                      counterpartName={passengerLabel(participation)}
                      whistle={<RideParticipationWhistleBoard participationId={participation.id} />}
                    />
                  ) : null}
                </article>
              ))}
              {!ownerOffer.participations.length ? (
                <p className="muted">No participation requests yet.</p>
              ) : null}
            </div>
            {acceptedParticipations.length ? (
              <form className="ride-form play-form ride-meeting-form" onSubmit={saveMeetingPoint}>
                <h3>Private meeting point</h3>
                <label className="play-field">
                  <span>Accepted passenger</span>
                  <select
                    className="play-input"
                    value={meetingParticipationId}
                    disabled={busy}
                    onChange={(event) => {
                      meetingDraftVersion.current++;
                      privateOperationGeneration.current++;
                      driverDraftDirty.current = false;
                      selectedMeetingParticipationId.current = event.target.value;
                      setMeetingParticipationId(event.target.value);
                      setDriverMeetingPoint(null);
                      setMeetingSelection(null);
                      setMeetingLabel("");
                    }}
                    required
                  >
                    <option value="">Choose accepted passenger</option>
                    {acceptedParticipations.map((participation) => (
                      <option key={participation.id} value={participation.id}>
                        {passengerLabel(participation)} - {participation.seatCount} seat
                      </option>
                    ))}
                  </select>
                </label>
                {canEditMeetingPoint ? (
                  <RidePrivateLocationSelector
                    key={meetingParticipationId}
                    title="Private meeting point"
                    value={meetingSelection}
                    onChange={(location) => {
                      meetingDraftVersion.current++;
                      driverDraftDirty.current = true;
                      setMeetingSelection(location);
                      setMeetingLabel(location?.label ?? "");
                    }}
                  />
                ) : (
                  <p className="muted">
                    Meeting points are read-only after departure or offer closure.
                  </p>
                )}
                {canEditMeetingPoint ? (
                  <button
                    className="ride-button ride-button--primary"
                    type="submit"
                    disabled={busy || !meetingParticipationId || !meetingSelection}
                  >
                    Save meeting point
                  </button>
                ) : null}
                {driverMeetingPoint ? (
                  <>
                    <p className="success">Saved: {driverMeetingPoint.label}</p>
                    <figure className="ride-map-preview ride-map-preview--private">
                      <RidePrivateMeetingPointMap meetingPoint={driverMeetingPoint} />
                      <figcaption>
                        <p className="eyebrow">PRIVATE EXACT PREVIEW</p>
                        <p className="muted">Visible only to the driver and accepted passenger.</p>
                      </figcaption>
                    </figure>
                    {driverMeetingPoint.latitude != null &&
                    driverMeetingPoint.longitude != null &&
                    meetingParticipationId ? (
                      <RideMeetingPointDirections
                        participationId={meetingParticipationId}
                        revision={driverMeetingPoint.updatedAt}
                      />
                    ) : null}
                  </>
                ) : null}
              </form>
            ) : null}
          </section>
        ) : (
          <PassengerParticipationPanel
            busy={busy}
            departureAt={offer.departureAt}
            meetingPoint={passengerMeetingPoint}
            myParticipation={myParticipation}
            rideDeparted={offer.status === "DEPARTED"}
            onRequestSeat={requestSeat}
            onCancel={(participation) => void setParticipationStatus(participation, "cancel")}
            onEndJourney={(participation) => void setParticipationStatus(participation, "complete")}
            onPickup={(participation) =>
              void setParticipationStatus(
                participation,
                participation.passengerConfirmedPickupAt ? "clear-pickup" : "pickup",
              )
            }
            seatCount={seatCount}
            setSeatCount={setSeatCount}
            destinationLabel={destinationLabel(offer.destination)}
            stops={offer.waypoints}
            dropoff={dropoff}
            setDropoff={selectDropoff}
            availableSeats={offer.availableSeats}
            joinState={
              offer.status !== "OPEN" ||
              offer.availableSeats <= 0 ||
              Date.parse(offer.departureAt) <= Date.now()
                ? "closed"
                : signedOut
                  ? "signed-out"
                  : canJoin
                    ? "ready"
                    : "unconfirmed"
            }
            signInHref={authenticationHref(`/rides/offers/${encodeURIComponent(offerId)}`)}
          />
        )}
      </section>
    </div>
  );
}

function PassengerParticipationPanel({
  busy,
  departureAt,
  meetingPoint,
  myParticipation,
  rideDeparted,
  onRequestSeat,
  onCancel,
  onEndJourney,
  onPickup,
  seatCount,
  setSeatCount,
  destinationLabel,
  stops,
  dropoff,
  setDropoff,
  availableSeats,
  joinState,
  signInHref,
}: {
  readonly busy: boolean;
  readonly departureAt: string;
  readonly meetingPoint: RideMeetingPoint | null;
  readonly myParticipation: RideParticipation | null;
  readonly rideDeparted: boolean;
  readonly onRequestSeat: (event: FormEvent<HTMLFormElement>) => void;
  readonly onCancel: (participation: RideParticipation) => void;
  readonly onEndJourney: (participation: RideParticipation) => void;
  readonly onPickup: (participation: RideParticipation) => void;
  readonly seatCount: string;
  readonly setSeatCount: (value: string) => void;
  readonly destinationLabel: string;
  readonly stops: readonly { readonly sequence: number; readonly areaLabel: string }[];
  readonly dropoff: string;
  readonly setDropoff: (value: string) => void;
  readonly availableSeats: number;
  /** closed: saved status, capacity or departure says so. The other three are about the viewer's session. */
  readonly joinState: "ready" | "signed-out" | "unconfirmed" | "closed";
  readonly signInHref: string | null;
}) {
  // A cancelled seat is not a live request: the passenger may request again while the Ride is bookable.
  if (myParticipation && myParticipation.status !== "CANCELLED") {
    return (
      <section className="ride-form panel">
        <p className="eyebrow">YOUR RIDE REQUEST</p>
        <h2>{myParticipation.status}</h2>
        <p>
          {myParticipation.seatCount} seat{myParticipation.seatCount === 1 ? "" : "s"} requested.
          This status is restored from your signed-in Ride participation.
        </p>
        <p className="muted">{agreedDropoffText(myParticipation)}</p>
        {["REQUESTED", "ACCEPTED"].includes(myParticipation.status) ? (
          // After departure a boarded passenger ends their journey instead of cancelling it.
          myParticipation.status === "ACCEPTED" &&
          rideDeparted &&
          (myParticipation.driverConfirmedPickupAt ||
            myParticipation.passengerConfirmedPickupAt) ? (
            <button
              className="ride-button ride-button--primary"
              type="button"
              disabled={busy}
              onClick={() => onEndJourney(myParticipation)}
            >
              End my journey
            </button>
          ) : (
            <button
              className="ride-button"
              type="button"
              disabled={busy}
              onClick={() => onCancel(myParticipation)}
            >
              Cancel
            </button>
          )
        ) : null}
        {myParticipation.status === "ACCEPTED" ? (
          <button
            className="ride-button"
            type="button"
            disabled={busy}
            onClick={() => onPickup(myParticipation)}
          >
            {myParticipation.passengerConfirmedPickupAt ? "Undo picked up" : "I was picked up"}
          </button>
        ) : null}
        {myParticipation.status === "ACCEPTED" ? (
          <RideCoordinationCard
            product="Share a Seat"
            viewer="Passenger"
            statusLabel="Accepted"
            timeLabel="Pickup time"
            time={departureAt}
            meetingPoint={
              <RideCoordinationMeetingPoint
                meetingPoint={meetingPoint}
                sharedLabel="Private meeting point"
                notSharedText="The driver has not shared the exact meeting point yet."
              />
            }
            route={
              meetingPoint?.latitude != null && meetingPoint.longitude != null ? (
                <RideMeetingPointDirections
                  participationId={myParticipation.id}
                  revision={meetingPoint.updatedAt}
                />
              ) : undefined
            }
            whistle={<RideParticipationWhistleBoard participationId={myParticipation.id} />}
          />
        ) : (
          <p className="muted">
            Exact meeting details remain private until the driver accepts this Ride participation.
          </p>
        )}
      </section>
    );
  }

  if (joinState === "closed") {
    return (
      <section className="ride-form panel">
        <p className="ride-state">This Ride is not accepting new participation requests.</p>
      </section>
    );
  }
  if (joinState === "signed-out") {
    return (
      <section className="ride-form panel">
        <p className="eyebrow">JOIN THIS RIDE</p>
        <p className="ride-state">Sign in to request a seat on this Ride.</p>
        {signInHref ? (
          <Link className="ride-button ride-button--primary" to={signInHref}>
            Sign in
          </Link>
        ) : (
          <span className="muted">Open HOOMA through Telegram to authenticate.</span>
        )}
      </section>
    );
  }
  if (joinState === "unconfirmed") {
    // The page's own error panel above carries the reason and its Retry.
    return (
      <section className="ride-form panel">
        <p className="ride-state">
          Your seat request status could not be confirmed right now. This Ride still has seats.
        </p>
      </section>
    );
  }

  return (
    <form className="ride-form play-form panel" onSubmit={onRequestSeat}>
      <p className="eyebrow">JOIN THIS RIDE</p>
      <label className="play-field">
        <span>Seats requested</span>
        <input
          className="play-input"
          type="number"
          min="1"
          max={availableSeats}
          inputMode="numeric"
          value={seatCount}
          onChange={(event) => setSeatCount(event.target.value)}
          required
        />
      </label>
      {stops.length > 0 ? (
        <label className="play-field">
          <span>Drop-off</span>
          <select
            className="play-input"
            value={dropoff}
            onChange={(event) => setDropoff(event.target.value)}
          >
            <option value="">{destinationLabel} (destination)</option>
            {stops.map((stop) => (
              <option key={stop.sequence} value={String(stop.sequence)}>
                {stop.areaLabel}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button
        className="ride-button ride-button--primary"
        type="submit"
        disabled={
          busy ||
          !Number.isInteger(Number(seatCount)) ||
          Number(seatCount) < 1 ||
          Number(seatCount) > availableSeats
        }
      >
        {busy ? "Requesting..." : "Request participation"}
      </button>
    </form>
  );
}

/** The drop-off agreed at booking. A seat booked before drop-offs were recorded has none to show. */
function agreedDropoffText(participation: RideParticipation): string {
  return participation.dropoff
    ? `Drop-off: ${participation.dropoff.label}`
    : "Drop-off: not recorded";
}
