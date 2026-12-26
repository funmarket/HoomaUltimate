import type { RideOfferForOwner } from "@hooma/contracts/rides";
import { RideOfferCommunitySharing } from "../RideCommunityChoices";
import { RidePlannedRoute } from "../RidePlannedRoute";
import { RideVehiclePhotoPanel } from "../RideVehiclePhotoPanel";
import { MeetingPointForm } from "./MeetingPointForm";
import { ParticipationRequests } from "./ParticipationRequests";
import type { OfferDetail } from "./useOfferDetail";

/** Everything the driver manages on their own Ride, one card for each concern. */
export function DriverControls({
  detail,
  ownerOffer,
}: {
  readonly detail: OfferDetail;
  readonly ownerOffer: RideOfferForOwner;
}) {
  const { offer, accountId, beforeDeparture, meetingPoint } = detail;
  if (!offer) return null;
  return (
    <>
      <section className="ride-card">
        <h2 className="ride-heading">Manage this Ride</h2>
        <LifecycleActions detail={detail} endedEarly={Boolean(ownerOffer.endedEarlyAt)} />
        {["OPEN", "FULL", "DEPARTED"].includes(offer.status) ? (
          <RidePlannedRoute
            offerId={offer.id}
            points={detail.journeyPoints}
            journeyKey={JSON.stringify([
              offer.status,
              offer.departureAt,
              offer.destination,
              ownerOffer.originLocation ?? null,
              ownerOffer.customDestinationLocation ?? null,
              detail.journeyPoints,
            ])}
          />
        ) : null}
      </section>
      <ParticipationRequests detail={detail} ownerOffer={ownerOffer} />
      {meetingPoint.passengers.length ? <MeetingPointForm detail={detail} /> : null}
      {beforeDeparture ? (
        <>
          <RideVehiclePhotoPanel
            offerId={offer.id}
            hasVehiclePhoto={offer.hasVehiclePhoto}
            onPhotoChange={detail.changeVehiclePhoto}
          />
          <RideOfferCommunitySharing key={`${accountId}:${offer.id}`} offerId={offer.id} />
        </>
      ) : null}
    </>
  );
}

function LifecycleActions({
  detail,
  endedEarly,
}: {
  readonly detail: OfferDetail;
  readonly endedEarly: boolean;
}) {
  const { offer, busy, driverCanActOnOpenOffer, changeOfferStatus, cancelOffer } = detail;
  if (driverCanActOnOpenOffer)
    return (
      <div className="ride-actions">
        <button
          className="ride-button ride-button--main"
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
    );
  if (offer?.status === "DEPARTED")
    return (
      <div className="ride-actions">
        <button
          className="ride-button ride-button--main"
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
          onClick={() => void changeOfferStatus("end-early")}
        >
          End ride early
        </button>
      </div>
    );
  if (offer?.status === "COMPLETED" && endedEarly)
    return <p className="ride-state">This ride was ended early.</p>;
  return null;
}
