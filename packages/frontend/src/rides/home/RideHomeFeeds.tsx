import type { PublicRideOffer, RideContext } from "@hooma/contracts/rides";
import { Link } from "react-router-dom";
import { contextQuery } from "../RideContextSelector";
import { RideOfferCard } from "../RideOfferCard";
import { useRideText } from "../use-ride-text";

/**
 * The next offered Ride, with the full list one tap away. People looking for a seat keep their own
 * list behind a second heading, so the page shows one Ride card only.
 */
export function RideHomeFeeds({
  context,
  offer,
  loading,
  photoUrl,
}: {
  readonly context: RideContext | undefined;
  readonly offer: PublicRideOffer | undefined;
  readonly loading: boolean;
  readonly photoUrl: (offerId: string) => string;
}) {
  const { t } = useRideText();
  const scopedQuery = contextQuery(context);
  return (
    <>
      <section className="ride-home-feed" aria-labelledby="ride-home-offers">
        <FeedHeading
          id="ride-home-offers"
          title={t("leavingSoon")}
          href={`/rides/offers${scopedQuery}`}
        />
        {offer ? <RideOfferCard offer={offer} photoUrl={photoUrl(offer.id)} /> : null}
        {!loading && !offer ? <p className="ride-empty-state">{t("noOffers")}</p> : null}
      </section>
      <section className="ride-home-feed" aria-labelledby="ride-home-requests">
        <FeedHeading
          id="ride-home-requests"
          title={t("seatsWanted")}
          href={`/rides/requests${scopedQuery}`}
        />
      </section>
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
      <Link className="ride-home-feed__all" to={href} aria-describedby={id}>
        {t("viewAll")}
      </Link>
    </div>
  );
}
