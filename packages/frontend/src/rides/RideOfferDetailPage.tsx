import { DriverControls } from "./offer-detail/DriverControls";
import { OfferMap } from "./offer-detail/OfferMap";
import { OfferSummary } from "./offer-detail/OfferSummary";
import { PassengerPanel } from "./offer-detail/PassengerPanel";
import { useOfferDetail } from "./offer-detail/useOfferDetail";
import { RideContacts } from "./RideContacts";
import { RidePageHead } from "./RidePageHead";
import { destinationLabel } from "./ride-view-model";

export function RideOfferDetailPage({ offerId }: { readonly offerId: string }) {
  const detail = useOfferDetail(offerId);
  const { offer, ownerOffer, loading, error, notice, memberError, passenger } = detail;

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state">Loading Ride offer...</p>
      </div>
    );
  const readFailure = error ? (
    <div className="ride-state error" role="alert">
      <p>{error}</p>
      <button className="ride-button" type="button" onClick={detail.retry}>
        Retry
      </button>
    </div>
  ) : null;
  if (!offer)
    return (
      <div className="hooma-lane--content">
        {readFailure ?? <p className="ride-state">Ride offer not found.</p>}
      </div>
    );

  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RidePageHead title={destinationLabel(offer.destination)} backTo="/rides" />
        {readFailure}
        <OfferSummary detail={detail} />
        {notice ? <p className="ride-state success">{notice}</p> : null}
        {memberError ? <p className="ride-state error">{memberError}</p> : null}
        <RideContacts
          kind="offers"
          rideId={offerId}
          refreshKey={`${offer.status}:${passenger.participation?.status ?? ""}`}
        />
        {ownerOffer ? (
          <DriverControls detail={detail} ownerOffer={ownerOffer} />
        ) : (
          <PassengerPanel detail={detail} />
        )}
        <OfferMap detail={detail} />
      </section>
    </div>
  );
}
