import type { PublicRideOffer, PublicRideRequest, RideContext } from "@hooma/contracts/rides";
import { Link } from "react-router-dom";
import { contextQuery } from "../RideContextSelector";
import { RideOfferCard } from "../RideOfferCard";
import { useRideText } from "../use-ride-text";
import { RideRequestTripCard } from "./RideRequestTripCard";

/** What is leaving soon: offered seats first, then people asking for one. */
export function RideHomeFeeds({
  context,
  offers,
  requests,
  loading,
  photoUrl,
}: {
  readonly context: RideContext | undefined;
  readonly offers: readonly PublicRideOffer[];
  readonly requests: readonly PublicRideRequest[];
  readonly loading: boolean;
  readonly photoUrl: (offerId: string) => string;
}) {
  const { t } = useRideText();
  const scopedQuery = contextQuery(context);
  const nothing = !loading && !offers.length && !requests.length;
  return (
    <>
      <section className="ride-home-feed" aria-labelledby="ride-home-offers">
        <FeedHeading
          id="ride-home-offers"
          title={t("leavingSoon")}
          href={`/rides/offers${scopedQuery}`}
        />
        {offers.map((offer) => (
          <RideOfferCard key={offer.id} offer={offer} photoUrl={photoUrl(offer.id)} />
        ))}
        {!loading && !offers.length ? <p className="ride-empty-state">{t("noOffers")}</p> : null}
      </section>
      <section className="ride-home-feed" aria-labelledby="ride-home-requests">
        <FeedHeading
          id="ride-home-requests"
          title={t("seatsWanted")}
          href={`/rides/requests${scopedQuery}`}
        />
        {requests.map((request) => (
          <RideRequestTripCard key={request.id} request={request} />
        ))}
        {!loading && !requests.length ? (
          <p className="ride-empty-state">{t("noRequests")}</p>
        ) : null}
      </section>
      {nothing ? (
        <Link className="ride-action ride-action--primary" to={`/rides/request${scopedQuery}`}>
          {t("requestRide")}
        </Link>
      ) : null}
    </>
  );
}

function FeedHeading({
  id,
  title,
  href,
}: {
  readonly id: string;
  readonly title: string;
  readonly href: string;
}) {
  const { t } = useRideText();
  return (
    <div className="ride-home-feed__head">
      <h2 id={id}>{title}</h2>
      <Link className="ride-link" to={href}>
        {t("viewAll")}
      </Link>
    </div>
  );
}
