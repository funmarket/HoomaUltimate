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
import { createRideApi } from "./api";
import { isExpectedPrivateMiss } from "./ride-private";
import { destinationLabel, errorMessage, formatRideTime, passengerLabel } from "./ride-view-model";
import { RideVehiclePhotoPanel } from "./RideVehiclePhotoPanel";
import { RideOfferLocationMap } from "./RideOfferLocationMap";
import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";
import {
  isCurrentRideDraftVersion,
  isCurrentRideOperation,
  startRideLifecycleRefresh,
} from "./ride-discovery-refresh";

export function RideOfferDetailPage({ offerId }: { readonly offerId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offer, setOffer] = useState<PublicRideOffer | null>(null);
  const [mapLocation, setMapLocation] = useState<PublicRideMapLocation | null>(null);
  const [ownerOffer, setOwnerOffer] = useState<RideOfferForOwner | null>(null);
  const [hasAuthorizedHistory, setHasAuthorizedHistory] = useState(false);
  const [myParticipation, setMyParticipation] = useState<RideParticipation | null>(null);
  const [passengerMeetingPoint, setPassengerMeetingPoint] = useState<RideMeetingPoint | null>(null);
  const [driverMeetingPoint, setDriverMeetingPoint] = useState<RideMeetingPoint | null>(null);
  const [privateOrigin, setPrivateOrigin] = useState<RidePrivateLocation | null>(null);
  const [seatCount, setSeatCount] = useState("1");
  const [meetingParticipationId, setMeetingParticipationId] = useState("");
  const selectedMeetingParticipationId = useRef("");
  const offerContextId = useRef(offerId);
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
  const [photoRevision, setPhotoRevision] = useState(0);
  const [authorizedPhotoUrl, setAuthorizedPhotoUrl] = useState<string | null>(null);
  const [meetingPointMapUrl, setMeetingPointMapUrl] = useState<string | null>(null);
  const [driverMeetingPointMapUrl, setDriverMeetingPointMapUrl] = useState<string | null>(null);
  const [privateAccessVersion, setPrivateAccessVersion] = useState(0);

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
    if (!passengerMeetingPoint) {
      setMeetingPointMapUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    const generation = privateOperationGeneration.current;
    setMeetingPointMapUrl(null);
    void api
      .getMeetingPointMapPreview(passengerMeetingPoint.participationId)
      .then((blob) => {
        if (!active || generation !== privateOperationGeneration.current) return;
        objectUrl = URL.createObjectURL(blob);
        setMeetingPointMapUrl(objectUrl);
      })
      .catch(() => {
        if (active) setMeetingPointMapUrl(null);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [
    api,
    privateAccessVersion,
    passengerMeetingPoint?.participationId,
    passengerMeetingPoint?.updatedAt,
  ]);

  useEffect(() => {
    if (!driverMeetingPoint || !driverReadAllowed.current) {
      setDriverMeetingPointMapUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    const participationId = driverMeetingPoint.participationId;
    const generation = privateOperationGeneration.current;
    setDriverMeetingPointMapUrl(null);
    void api
      .getMeetingPointMapPreview(participationId)
      .then((blob) => {
        if (
          !active ||
          generation !== privateOperationGeneration.current ||
          !driverReadAllowed.current ||
          selectedMeetingParticipationId.current !== participationId
        )
          return;
        objectUrl = URL.createObjectURL(blob);
        setDriverMeetingPointMapUrl(objectUrl);
      })
      .catch(() => {
        if (active) setDriverMeetingPointMapUrl(null);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [
    api,
    driverMeetingPoint?.participationId,
    driverMeetingPoint?.updatedAt,
    privateAccessVersion,
  ]);

  useEffect(() => {
    let active = true;
    const requestedOfferId = offerId;
    const refreshGeneration = ++offerRefreshGeneration.current;
    const isCurrentRefresh = () =>
      active &&
      isCurrentRideOperation(
        { resourceId: requestedOfferId, generation: refreshGeneration },
        { resourceId: offerContextId.current, generation: offerRefreshGeneration.current },
      );
    const firstLoadForOffer = offerContextId.current !== offerId;
    if (firstLoadForOffer) {
      offerContextId.current = offerId;
      privateOperationGeneration.current++;
      privateAuthorizationKey.current = "";
      driverReadAllowed.current = false;
      driverWriteAllowed.current = false;
      driverDraftDirty.current = false;
      selectedMeetingParticipationId.current = "";
      setOffer(null);
      setOwnerOffer(null);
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
    void Promise.all([
      api.getOffer(offerId).catch(() => null),
      api.manageOffer(offerId).catch((reason) => {
        if (isExpectedPrivateMiss(reason)) return null;
        throw reason;
      }),
      api.getAuthorizedOfferHistory(offerId).catch(() => null),
      api.getMyParticipation(offerId).catch((reason) => {
        if (isExpectedPrivateMiss(reason)) return null;
        throw reason;
      }),
      api.getPrivateOfferOrigin(offerId).catch(() => null),
    ])
      .then(
        async ([
          publicOffer,
          privateOffer,
          historicalOffer,
          restoredParticipation,
          restoredOrigin,
        ]) => {
          if (!isCurrentRefresh()) return;
          const visibleOffer = publicOffer ?? privateOffer ?? historicalOffer;
          if (!visibleOffer) throw new Error("Ride offer not found or unavailable");
          const departureFuture = Date.parse(visibleOffer.departureAt) > Date.now();
          const activeStatus = ["OPEN", "FULL"].includes(visibleOffer.status);
          const meetingReadEligible =
            (activeStatus && departureFuture) || visibleOffer.status === "DEPARTED";
          const accepted =
            privateOffer?.participations.filter(
              (participation) => participation.status === "ACCEPTED",
            ) ?? [];
          const previousSelection = selectedMeetingParticipationId.current;
          const selected = previousSelection
            ? (accepted.find((participation) => participation.id === previousSelection) ?? null)
            : (accepted[0] ?? null);
          const canDriverRead = Boolean(privateOffer && meetingReadEligible && selected);
          const canDriverWrite = Boolean(
            privateOffer && activeStatus && departureFuture && selected,
          );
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
            setPrivateAccessVersion((value) => value + 1);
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
          let restoredMeetingPoint: RideMeetingPoint | null = null;
          const privateReadGeneration = privateOperationGeneration.current;
          if (canPassengerRead && restoredParticipation) {
            restoredMeetingPoint = await api
              .getMeetingPoint(restoredParticipation.id)
              .catch((reason) => {
                if (isExpectedPrivateMiss(reason)) return null;
                throw reason;
              });
          }
          if (!isCurrentRefresh() || privateReadGeneration !== privateOperationGeneration.current)
            return;
          setOffer(visibleOffer);
          setOwnerOffer(privateOffer);
          setHasAuthorizedHistory(
            Boolean(privateOffer || historicalOffer || restoredParticipation),
          );
          setMyParticipation(restoredParticipation);
          passengerMeetingPointParticipationId.current =
            restoredMeetingPoint?.participationId ?? "";
          setPassengerMeetingPoint(restoredMeetingPoint);
          setPrivateOrigin(restoredOrigin ?? privateOffer?.originLocation ?? null);
        },
      )
      .catch((reason) => {
        if (isCurrentRefresh()) setError(errorMessage(reason, "Ride offer could not be loaded"));
      })
      .finally(() => {
        if (isCurrentRefresh()) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, offerId, refreshToken]);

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
          selectedMeetingParticipationId.current === requestedParticipationId &&
          !isExpectedPrivateMiss(reason)
        )
          setMemberError(
            protectedError(reason, "Unable to restore this passenger's meeting point"),
          );
      });
    return () => {
      active = false;
    };
  }, [api, meetingParticipationId, protectedError, refreshToken]);

  async function requestSeat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !offer ||
      offer.status !== "OPEN" ||
      Date.parse(offer.departureAt) <= Date.now() ||
      !Number.isInteger(Number(seatCount)) ||
      Number(seatCount) < 1 ||
      Number(seatCount) > offer.availableSeats
    )
      return;
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      const participation = await api.requestParticipation(offerId, {
        seatCount: Number(seatCount),
      });
      setMyParticipation(participation);
      setNotice(
        "Ride participation requested. The driver must accept before exact meeting details are visible.",
      );
    } catch (reason) {
      setMemberError(protectedError(reason, "Unable to request this Ride"));
    } finally {
      setBusy(false);
    }
  }

  async function setParticipationStatus(
    participation: RideParticipation,
    action: "accept" | "reject" | "cancel",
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
      setRefreshToken((value) => value + 1);
      setNotice(
        `Participation ${action === "accept" ? "accepted" : action === "reject" ? "rejected" : "cancelled"}.`,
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

  async function cancelOffer() {
    if (
      !offer ||
      !["OPEN", "FULL"].includes(offer.status) ||
      Date.parse(offer.departureAt) <= Date.now()
    )
      return;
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

  async function changeOfferStatus(action: "depart" | "complete") {
    if (
      !offer ||
      (action === "depart" &&
        (!ownerOffer ||
          !["OPEN", "FULL"].includes(offer.status) ||
          Date.parse(offer.departureAt) <= Date.now())) ||
      (action === "complete" && (!ownerOffer || offer.status !== "DEPARTED"))
    )
      return;
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      if (action === "depart") await api.departOffer(offerId);
      else await api.completeOffer(offerId);
      setRefreshToken((value) => value + 1);
      setNotice(action === "depart" ? "Departure confirmed." : "Ride marked completed.");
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
  if (error)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error}</p>
      </div>
    );
  if (!offer)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Ride offer not found.</p>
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
          </figure>
        ) : (
          <p className="ride-state panel">
            This Ride is closed. Authorized history remains available.
          </p>
        )}

        {notice ? <p className="ride-state panel success">{notice}</p> : null}
        {memberError ? <p className="ride-state panel error">{memberError}</p> : null}

        {ownerOffer ? (
          <section className="ride-owner panel">
            <div>
              <p className="eyebrow">DRIVER CONTROLS</p>
              <h2>Manage this Ride</h2>
            </div>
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
            {activeBeforeCutoff ? (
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
                  onClick={() => void cancelOffer()}
                >
                  Cancel Ride offer
                </button>
              </div>
            ) : offer.status === "DEPARTED" ? (
              <button
                className="ride-button ride-button--primary"
                type="button"
                disabled={busy}
                onClick={() => void changeOfferStatus("complete")}
              >
                Mark Ride completed
              </button>
            ) : null}
            <div className="ride-participations">
              <h3>Participation requests</h3>
              {ownerOffer.participations.map((participation) => (
                <article className="ride-participation" key={participation.id}>
                  <div>
                    <strong>{participation.status}</strong>
                    <span>
                      {passengerLabel(participation)} - {participation.seatCount} seat
                      {participation.seatCount === 1 ? "" : "s"}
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
                    ) : null}
                  </div>
                </article>
              ))}
              {!ownerOffer.participations.length ? (
                <p className="muted">No participation requests yet.</p>
              ) : null}
            </div>
            {acceptedParticipations.length ? (
              <form className="ride-form ride-meeting-form" onSubmit={saveMeetingPoint}>
                <h3>Private meeting point</h3>
                <label className="ride-field">
                  <span>Accepted passenger</span>
                  <select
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
                      <img
                        className="ride-map-preview__image"
                        src={driverMeetingPointMapUrl ?? undefined}
                        alt={`Private meeting point preview for ${driverMeetingPoint.label}`}
                      />
                      <figcaption>
                        <p className="eyebrow">PRIVATE EXACT PREVIEW</p>
                        <p className="muted">Visible only to the driver and accepted passenger.</p>
                      </figcaption>
                    </figure>
                  </>
                ) : null}
              </form>
            ) : null}
          </section>
        ) : (
          <PassengerParticipationPanel
            busy={busy}
            meetingPoint={passengerMeetingPoint}
            meetingPointMapUrl={meetingPointMapUrl}
            myParticipation={myParticipation}
            onRequestSeat={requestSeat}
            seatCount={seatCount}
            setSeatCount={setSeatCount}
            availableSeats={offer.availableSeats}
            canRequestParticipation={
              offer.status === "OPEN" &&
              offer.availableSeats > 0 &&
              Date.parse(offer.departureAt) > Date.now()
            }
          />
        )}
      </section>
    </div>
  );
}

function PassengerParticipationPanel({
  busy,
  meetingPoint,
  meetingPointMapUrl,
  myParticipation,
  onRequestSeat,
  seatCount,
  setSeatCount,
  availableSeats,
  canRequestParticipation,
}: {
  readonly busy: boolean;
  readonly meetingPoint: RideMeetingPoint | null;
  readonly meetingPointMapUrl: string | null;
  readonly myParticipation: RideParticipation | null;
  readonly onRequestSeat: (event: FormEvent<HTMLFormElement>) => void;
  readonly seatCount: string;
  readonly setSeatCount: (value: string) => void;
  readonly availableSeats: number;
  readonly canRequestParticipation: boolean;
}) {
  if (myParticipation) {
    return (
      <section className="ride-form panel">
        <p className="eyebrow">YOUR RIDE REQUEST</p>
        <h2>{myParticipation.status}</h2>
        <p>
          {myParticipation.seatCount} seat{myParticipation.seatCount === 1 ? "" : "s"} requested.
          This status is restored from your signed-in Ride participation.
        </p>
        {myParticipation.status === "ACCEPTED" ? (
          <div className="ride-meeting-point">
            <strong>Private meeting point</strong>
            {meetingPoint ? (
              <>
                <span>{meetingPoint.label}</span>
                {meetingPointMapUrl ? (
                  <img
                    className="ride-map-preview__image"
                    src={meetingPointMapUrl}
                    alt={`Private meeting point near ${meetingPoint.label}`}
                  />
                ) : null}
              </>
            ) : (
              <span>The driver has not shared the exact meeting point yet.</span>
            )}
          </div>
        ) : (
          <p className="muted">
            Exact meeting details remain private until the driver accepts this Ride participation.
          </p>
        )}
      </section>
    );
  }

  if (!canRequestParticipation) {
    return (
      <section className="ride-form panel">
        <p className="ride-state">
          {myParticipation
            ? "Your participation is retained in Ride history."
            : "This Ride is not accepting new participation requests."}
        </p>
      </section>
    );
  }

  return (
    <form className="ride-form panel" onSubmit={onRequestSeat}>
      <p className="eyebrow">JOIN THIS RIDE</p>
      <label className="ride-field">
        <span>Seats requested</span>
        <input
          type="number"
          min="1"
          max={availableSeats}
          inputMode="numeric"
          value={seatCount}
          onChange={(event) => setSeatCount(event.target.value)}
          required
        />
      </label>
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
