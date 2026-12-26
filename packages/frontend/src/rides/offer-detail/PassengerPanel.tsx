import { Link } from "react-router-dom";
import type { PublicRideOffer, RideParticipation } from "@hooma/contracts/rides";
import { RideParticipationWhistleBoard } from "../../whistle/HoomaWhistleBoard";
import { RidePersonCard } from "../card/RidePersonCard";
import { seatsLabel, statusLabel, statusTone } from "../mine/ride-mine-model";
import { RideCoordinationCard, RideCoordinationMeetingPoint } from "../RideCoordinationCard";
import { RideMeetingPointDirections } from "../RideMeetingPointDirections";
import { destinationLabel } from "../ride-view-model";
import { agreedDropoffText } from "./dropoff";
import type { OfferDetail } from "./useOfferDetail";

/** A passenger's side of the Ride: their seat once they asked for one, else how to ask. */
export function PassengerPanel({ detail }: { readonly detail: OfferDetail }) {
  const { offer, passenger, beforeDeparture } = detail;
  if (!offer) return null;
  // A cancelled seat is not a live request: the passenger may request again while the Ride is bookable.
  const { participation } = passenger;
  if (participation && participation.status !== "CANCELLED")
    return <PassengerSeat detail={detail} offer={offer} participation={participation} />;

  // Saved status, capacity or departure closes the Ride; the other answers are about the viewer's session.
  if (offer.status !== "OPEN" || offer.availableSeats <= 0 || !beforeDeparture)
    return <p className="ride-state">This Ride is not accepting new participation requests.</p>;
  if (passenger.signedOut)
    return (
      <section className="ride-card">
        <h2 className="ride-heading">Join this Ride</h2>
        <p>Sign in to request a seat on this Ride.</p>
        {passenger.signInHref ? (
          <Link className="ride-button ride-button--main" to={passenger.signInHref}>
            Sign in
          </Link>
        ) : (
          <p className="ride-state">Open HOOMA through Telegram to authenticate.</p>
        )}
      </section>
    );
  // The page's own error above carries the reason and its Retry.
  if (!passenger.canJoin)
    return (
      <p className="ride-state">
        Your seat request status could not be confirmed right now. This Ride still has seats.
      </p>
    );
  return <JoinForm detail={detail} offer={offer} />;
}

function PassengerSeat({
  detail,
  offer,
  participation,
}: {
  readonly detail: OfferDetail;
  readonly offer: PublicRideOffer;
  readonly participation: RideParticipation;
}) {
  const { busy, passenger, setParticipationStatus } = detail;
  const { meetingPoint } = passenger;
  const accepted = participation.status === "ACCEPTED";
  const boarded = Boolean(
    participation.driverConfirmedPickupAt || participation.passengerConfirmedPickupAt,
  );
  return (
    <RidePersonCard
      name="Your seat request"
      note={`${seatsLabel(participation.seatCount)} · ${agreedDropoffText(participation)}`}
      status={{ label: statusLabel(participation.status), tone: statusTone(participation.status) }}
      actions={
        accepted || participation.status === "REQUESTED" ? (
          <div className="ride-actions">
            {accepted ? (
              <button
                className="ride-button"
                type="button"
                disabled={busy}
                onClick={() =>
                  void setParticipationStatus(
                    participation,
                    participation.passengerConfirmedPickupAt ? "clear-pickup" : "pickup",
                  )
                }
              >
                {participation.passengerConfirmedPickupAt ? "Undo picked up" : "I was picked up"}
              </button>
            ) : null}
            {/* After departure a boarded passenger ends their journey instead of cancelling it. */}
            {accepted && offer.status === "DEPARTED" && boarded ? (
              <button
                className="ride-button ride-button--main"
                type="button"
                disabled={busy}
                onClick={() => void setParticipationStatus(participation, "complete")}
              >
                End my journey
              </button>
            ) : (
              <button
                className="ride-button"
                type="button"
                disabled={busy}
                onClick={() => void setParticipationStatus(participation, "cancel")}
              >
                Cancel
              </button>
            )}
          </div>
        ) : null
      }
    >
      {accepted ? (
        <RideCoordinationCard
          product="Share a Seat"
          viewer="Passenger"
          statusLabel="Accepted"
          timeLabel="Pickup time"
          time={offer.departureAt}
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
                participationId={participation.id}
                revision={meetingPoint.updatedAt}
              />
            ) : undefined
          }
          whistle={<RideParticipationWhistleBoard participationId={participation.id} />}
        />
      ) : (
        <p className="ride-state">
          Exact meeting details remain private until the driver accepts this Ride participation.
        </p>
      )}
    </RidePersonCard>
  );
}

function JoinForm({
  detail,
  offer,
}: {
  readonly detail: OfferDetail;
  readonly offer: PublicRideOffer;
}) {
  const { busy, passenger } = detail;
  const seats = Number(passenger.seatCount);
  return (
    <form className="play-form ride-card" onSubmit={passenger.requestSeat}>
      <h2 className="ride-heading">Join this Ride</h2>
      <label className="play-field">
        <span>Seats requested</span>
        <input
          className="play-input"
          type="number"
          min="1"
          max={offer.availableSeats}
          inputMode="numeric"
          value={passenger.seatCount}
          onChange={(event) => passenger.setSeatCount(event.target.value)}
          required
        />
      </label>
      {offer.waypoints.length > 0 ? (
        <label className="play-field">
          <span>Drop-off</span>
          <select
            className="play-input"
            value={passenger.dropoff}
            onChange={(event) => passenger.selectDropoff(event.target.value)}
          >
            <option value="">{destinationLabel(offer.destination)} (destination)</option>
            {offer.waypoints.map((stop) => (
              <option key={stop.sequence} value={String(stop.sequence)}>
                {stop.areaLabel}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button
        className="ride-button ride-button--main"
        type="submit"
        disabled={busy || !Number.isInteger(seats) || seats < 1 || seats > offer.availableSeats}
      >
        {busy ? "Requesting..." : "Request participation"}
      </button>
    </form>
  );
}
