import { useEffect, useMemo, useState, type FormEvent } from "react";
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

export function RideOfferDetailPage({ offerId }: { readonly offerId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offer, setOffer] = useState<PublicRideOffer | null>(null);
  const [mapLocation, setMapLocation] = useState<PublicRideMapLocation | null>(null);
  const [ownerOffer, setOwnerOffer] = useState<RideOfferForOwner | null>(null);
  const [myParticipation, setMyParticipation] = useState<RideParticipation | null>(null);
  const [meetingPoint, setMeetingPoint] = useState<RideMeetingPoint | null>(null);
  const [privateOrigin, setPrivateOrigin] = useState<RidePrivateLocation | null>(null);
  const [seatCount, setSeatCount] = useState("1");
  const [meetingParticipationId, setMeetingParticipationId] = useState("");
  const [meetingLabel, setMeetingLabel] = useState("");
  const [meetingSelection, setMeetingSelection] = useState<RidePrivateLocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [memberError, setMemberError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const [photoRevision, setPhotoRevision] = useState(0);
  const [meetingPointMapUrl, setMeetingPointMapUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!meetingPoint) {
      setMeetingPointMapUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    void api
      .getMeetingPointMapPreview(meetingPoint.participationId)
      .then((blob) => {
        if (!active) return;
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
  }, [api, meetingPoint?.participationId, meetingPoint?.updatedAt]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setMeetingPoint(null);
    setPrivateOrigin(null);
    setMapLocation(null);
    void api
      .getOfferMapLocation(offerId)
      .then((location) => {
        if (active) setMapLocation(location);
      })
      .catch(() => {
        if (active) setMapLocation(null);
      });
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
          const visibleOffer = publicOffer ?? privateOffer ?? historicalOffer;
          if (!visibleOffer) throw new Error("Ride offer not found or unavailable");
          let restoredMeetingPoint: RideMeetingPoint | null = null;
          if (restoredParticipation?.status === "ACCEPTED") {
            restoredMeetingPoint = await api
              .getMeetingPoint(restoredParticipation.id)
              .catch((reason) => {
                if (isExpectedPrivateMiss(reason)) return null;
                throw reason;
              });
          }
          if (!active) return;
          setOffer(visibleOffer);
          setOwnerOffer(privateOffer);
          setMyParticipation(restoredParticipation);
          setMeetingPoint(restoredMeetingPoint);
          setPrivateOrigin(restoredOrigin ?? privateOffer?.originLocation ?? null);
        },
      )
      .catch((reason) => {
        if (active) setError(errorMessage(reason, "Ride offer could not be loaded"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, offerId, refreshToken]);

  useEffect(() => {
    if (!meetingParticipationId) {
      setMeetingPoint(null);
      setMeetingSelection(null);
      return;
    }
    let active = true;
    setMeetingPoint(null);
    setMeetingSelection(null);
    setMeetingLabel("");
    void api
      .getMeetingPoint(meetingParticipationId)
      .then((saved) => {
        if (!active) return;
        setMeetingPoint(saved);
        setMeetingLabel(saved.label);
        if (saved.latitude !== null && saved.longitude !== null) {
          setMeetingSelection({
            label: saved.label,
            latitude: saved.latitude,
            longitude: saved.longitude,
          });
        }
      })
      .catch((reason) => {
        if (active && !isExpectedPrivateMiss(reason))
          setMemberError(
            protectedError(reason, "Unable to restore this passenger's meeting point"),
          );
      });
    return () => {
      active = false;
    };
  }, [api, meetingParticipationId, protectedError]);

  async function requestSeat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    if (!meetingParticipationId) return;
    setBusy(true);
    setMemberError("");
    setNotice("");
    try {
      const saved = await api.setMeetingPoint(offerId, meetingParticipationId, {
        label: meetingSelection?.label ?? meetingLabel.trim(),
        latitude: meetingSelection?.latitude ?? null,
        longitude: meetingSelection?.longitude ?? null,
      });
      setMeetingPoint(saved);
      setNotice("Exact meeting point saved for authorized Ride parties.");
    } catch (reason) {
      setMemberError(protectedError(reason, "Unable to save meeting point"));
    } finally {
      setBusy(false);
    }
  }

  async function cancelOffer() {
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

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-detail">
        <article className="ride-detail-card panel">
          <div className="ride-detail-card__photo">
            {offer.hasVehiclePhoto ? (
              <img src={`${api.offerPhotoUrl(offer.id)}?v=${photoRevision}`} alt="" />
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

        {["OPEN", "FULL", "DEPARTED"].includes(offer.status) ? (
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
            {offer.status === "OPEN" || offer.status === "FULL" ? (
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
                        <button
                          className="ride-button ride-button--primary"
                          type="button"
                          disabled={busy}
                          onClick={() => void setParticipationStatus(participation, "accept")}
                        >
                          Accept
                        </button>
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
                    onChange={(event) => {
                      setMeetingParticipationId(event.target.value);
                      setMeetingPoint(null);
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
                <RidePrivateLocationSelector
                  title="Private meeting point"
                  value={meetingSelection}
                  onChange={(location) => {
                    setMeetingSelection(location);
                    setMeetingLabel(location?.label ?? "");
                  }}
                />
                <button
                  className="ride-button ride-button--primary"
                  type="submit"
                  disabled={busy || !meetingParticipationId || !meetingSelection}
                >
                  Save meeting point
                </button>
                {meetingPoint ? (
                  <>
                    <p className="success">Saved: {meetingPoint.label}</p>
                    <figure className="ride-map-preview ride-map-preview--private">
                      <img
                        className="ride-map-preview__image"
                        src={meetingPointMapUrl ?? undefined}
                        alt={`Private meeting point preview for ${meetingPoint.label}`}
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
            meetingPoint={meetingPoint}
            meetingPointMapUrl={meetingPointMapUrl}
            myParticipation={myParticipation}
            onRequestSeat={requestSeat}
            seatCount={seatCount}
            setSeatCount={setSeatCount}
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
}: {
  readonly busy: boolean;
  readonly meetingPoint: RideMeetingPoint | null;
  readonly meetingPointMapUrl: string | null;
  readonly myParticipation: RideParticipation | null;
  readonly onRequestSeat: (event: FormEvent<HTMLFormElement>) => void;
  readonly seatCount: string;
  readonly setSeatCount: (value: string) => void;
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

  return (
    <form className="ride-form panel" onSubmit={onRequestSeat}>
      <p className="eyebrow">JOIN THIS RIDE</p>
      <label className="ride-field">
        <span>Seats requested</span>
        <input
          type="number"
          min="1"
          inputMode="numeric"
          value={seatCount}
          onChange={(event) => setSeatCount(event.target.value)}
          required
        />
      </label>
      <button className="ride-button ride-button--primary" type="submit" disabled={busy}>
        {busy ? "Requesting..." : "Request participation"}
      </button>
    </form>
  );
}
