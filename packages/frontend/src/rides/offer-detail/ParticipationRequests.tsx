import type { RideOfferForOwner, RideParticipation } from "@hooma/contracts/rides";
import { RideParticipationWhistleBoard } from "../../whistle/HoomaWhistleBoard";
import { RidePersonCard } from "../card/RidePersonCard";
import { seatsLabel, statusLabel, statusTone } from "../mine/ride-mine-model";
import { RideCoordinationCard } from "../RideCoordinationCard";
import { passengerLabel } from "../ride-view-model";
import { agreedDropoffText } from "./dropoff";
import type { OfferDetail } from "./useOfferDetail";

/** The passengers who asked for a seat, and what the driver may do for each. */
export function ParticipationRequests({
  detail,
  ownerOffer,
}: {
  readonly detail: OfferDetail;
  readonly ownerOffer: RideOfferForOwner;
}) {
  return (
    <>
      <h2 className="ride-heading">Participation requests</h2>
      {ownerOffer.participations.map((participation) => (
        <RidePersonCard
          key={participation.id}
          name={passengerLabel(participation)}
          note={`${seatsLabel(participation.seatCount)} · ${agreedDropoffText(participation)}`}
          status={{
            label: statusLabel(participation.status),
            tone: statusTone(participation.status),
          }}
          actions={<ParticipationActions detail={detail} participation={participation} />}
        >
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
        </RidePersonCard>
      ))}
      {!ownerOffer.participations.length ? (
        <p className="ride-state">No participation requests yet.</p>
      ) : null}
    </>
  );
}

function ParticipationActions({
  detail,
  participation,
}: {
  readonly detail: OfferDetail;
  readonly participation: RideParticipation;
}) {
  const { offer, busy, beforeDeparture, setParticipationStatus } = detail;
  if (!offer) return null;
  if (participation.status === "REQUESTED")
    return (
      <div className="ride-actions">
        {offer.status === "OPEN" &&
        beforeDeparture &&
        participation.seatCount <= offer.availableSeats ? (
          <button
            className="ride-button ride-button--main"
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
      </div>
    );
  if (participation.status === "ACCEPTED")
    return (
      <div className="ride-actions">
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
          onClick={() => void setParticipationStatus(participation, "cancel")}
        >
          Remove
        </button>
      </div>
    );
  return null;
}
