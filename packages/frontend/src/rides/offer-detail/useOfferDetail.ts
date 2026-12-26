import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  PublicRideOffer,
  RideMeetingPoint,
  RideOfferForOwner,
  RideParticipation,
  RidePrivateLocation,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../../context";
import { useIdentityScope } from "../../identity-scope";
import { createRideApi } from "../api";
import { readOfferDetail, isExpectedMeetingPointMiss } from "../ride-private";
import { errorMessage } from "../ride-view-model";
import {
  isCurrentRideDraftVersion,
  isCurrentRideOperation,
  startRideLifecycleRefresh,
} from "../ride-discovery-refresh";
import { readMeetingAccess } from "./meeting-access";
import { useJourneyPoints } from "./useJourneyPoints";
import { useOfferActions } from "./useOfferActions";
import { useOfferMapLocation } from "./useOfferMapLocation";
import { useOfferPhoto } from "./useOfferPhoto";
import { useSeatRequest } from "./useSeatRequest";

export type OfferDetail = ReturnType<typeof useOfferDetail>;

/** One Offer as this viewer may read it, and every action its driver or passenger may take. */
export function useOfferDetail(offerId: string) {
  const { transport, protectedError, authenticationHref } = useHoomaFrontend();
  const accountId = useIdentityScope();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offer, setOffer] = useState<PublicRideOffer | null>(null);
  const [ownerOffer, setOwnerOffer] = useState<RideOfferForOwner | null>(null);
  const [hasAuthorizedHistory, setHasAuthorizedHistory] = useState(false);
  const [canJoin, setCanJoin] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [myParticipation, setMyParticipation] = useState<RideParticipation | null>(null);
  const [passengerMeetingPoint, setPassengerMeetingPoint] = useState<RideMeetingPoint | null>(null);
  const [driverMeetingPoint, setDriverMeetingPoint] = useState<RideMeetingPoint | null>(null);
  const [privateOrigin, setPrivateOrigin] = useState<RidePrivateLocation | null>(null);
  const [meetingParticipationId, setMeetingParticipationId] = useState("");
  const selectedMeetingParticipationId = useRef("");
  const offerContextId = useRef(offerId);
  const offerContextAccountId = useRef(accountId);
  const liveAccountId = useRef(accountId);
  liveAccountId.current = accountId;
  const privateOperationGeneration = useRef(0);
  const offerRefreshGeneration = useRef(0);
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
  const refresh = () => setRefreshToken((value) => value + 1);
  const feedback = { setBusy, setMemberError, setNotice };
  const mapLocation = useOfferMapLocation(api, offerId, refreshToken);
  const journeyPoints = useJourneyPoints({
    api,
    offerId,
    origin: privateOrigin,
    readStops: Boolean(
      offer?.waypoints.length && (ownerOffer || myParticipation?.status === "ACCEPTED"),
    ),
    refreshToken,
  });
  const photo = useOfferPhoto({ api, offer, setOffer, authorized: hasAuthorizedHistory });
  const seatRequest = useSeatRequest({
    api,
    offer,
    offerId,
    accountId,
    canJoin,
    feedback,
    refresh,
    onRequested: setMyParticipation,
  });
  const actions = useOfferActions({ api, offer, ownerOffer, offerId, feedback, refresh });

  useEffect(() => startRideLifecycleRefresh(() => setRefreshToken((value) => value + 1)), []);

  useEffect(() => {
    if (!offer || !["OPEN", "FULL"].includes(offer.status)) return;
    const delay = Math.max(1, Date.parse(offer.departureAt) - Date.now());
    const timer = window.setTimeout(() => setRefreshToken((value) => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [offer?.departureAt, offer?.status]);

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
        const { selected, canDriverRead, canDriverWrite, canPassengerRead } = readMeetingAccess({
          offer: visibleOffer,
          ownerOffer: privateOffer,
          participation: restoredParticipation,
          previousSelection: selectedMeetingParticipationId.current,
        });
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

  return {
    accountId,
    offer,
    ownerOffer,
    loading,
    busy,
    error,
    notice,
    memberError,
    retry: refresh,
    beforeDeparture,
    vehiclePhotoUrl: photo.url,
    changeVehiclePhoto: photo.change,
    privateOrigin,
    mapLocation,
    journeyPoints,
    mapPreviewUrl: api.offerMapPreviewUrl(offerId),
    ...actions,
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
      ...seatRequest,
    },
  };
}
