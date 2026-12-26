import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { PublicRideOffer, PublicRideRequest, RideContext } from "@hooma/contracts/rides";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import { createRideApi } from "../api";
import { contextQuery } from "../RideContextSelector";
import { RideOfferCard } from "../RideOfferCard";
import { RideTabs, rideTabPanel } from "../RideTabs";
import { useRideDiscoveryList } from "../useRideDiscoveryList";
import { useRideText } from "../use-ride-text";
import { RideRequestTripCard } from "../card/RideRequestTripCard";

type Feed = "offers" | "requests";
const TABS_ID = "ride-home-feed";
const offerCutoff = (offer: PublicRideOffer) => offer.departureAt;
const requestCutoff = (request: PublicRideRequest) => request.expiresAt;
/** The home page shows this many; the full list holds the rest. */
const homeRides = (context: RideContext | undefined) => ({
  limit: 10,
  ...(context ? { context } : {}),
});

/**
 * What is happening now, one list at a time: Rides leaving soon first, people looking for a seat
 * beside it. Only the chosen list is read, and it ends with the way to its full list.
 */
export function RideHomeFeeds({ context }: { readonly context: RideContext | undefined }) {
  const { t } = useRideText();
  const [feed, setFeed] = useState<Feed>("offers");
  return (
    <section className="ride-home-feed">
      <RideTabs
        id={TABS_ID}
        label={`${t("leavingSoon")}, ${t("seatsWanted")}`}
        tabs={[
          { key: "offers", label: t("leavingSoon") },
          { key: "requests", label: t("seatsWanted") },
        ]}
        selected={feed}
        onSelect={setFeed}
      />
      <div {...rideTabPanel(TABS_ID, feed)}>
        {feed === "offers" ? <OfferFeed context={context} /> : <RequestFeed context={context} />}
      </div>
      <Link
        className="ride-button"
        to={`/rides/${feed}${contextQuery(context)}`}
        aria-describedby={`${TABS_ID}-tab-${feed}`}
      >
        {t("viewAll")}
      </Link>
    </section>
  );
}

function OfferFeed({ context }: { readonly context: RideContext | undefined }) {
  const { t } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const read = useCallback(
    (_cursor: string | undefined, signal: AbortSignal) =>
      api.listOffers(homeRides(context), signal),
    [api, context],
  );
  const { items, loading, error } = useRideDiscoveryList(read, offerCutoff, "offers");
  return (
    <FeedState
      loading={loading}
      failed={Boolean(error)}
      empty={items.length ? null : t("noOffers")}
    >
      {items.map((offer) => (
        <RideOfferCard key={offer.id} offer={offer} photoUrl={api.offerPhotoUrl(offer.id)} />
      ))}
    </FeedState>
  );
}

function RequestFeed({ context }: { readonly context: RideContext | undefined }) {
  const { t } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const read = useCallback(
    (_cursor: string | undefined, signal: AbortSignal) =>
      api.listRequests(homeRides(context), signal),
    [api, context],
  );
  const { items, loading, error } = useRideDiscoveryList(read, requestCutoff, "requests");
  return (
    <FeedState
      loading={loading}
      failed={Boolean(error)}
      empty={items.length ? null : t("noPublicRequests")}
    >
      {items.map((request) => (
        <RideRequestTripCard key={request.id} request={request} />
      ))}
    </FeedState>
  );
}

function FeedState({
  loading,
  failed,
  empty,
  children,
}: {
  readonly loading: boolean;
  readonly failed: boolean;
  readonly empty: string | null;
  readonly children: ReactNode;
}) {
  const { t } = useRideText();
  if (loading) return <p className="ride-state">{t("loadingActivity")}</p>;
  return (
    <div className="ride-list">
      {failed ? <p className="ride-state error">{t("activityUnavailable")}</p> : null}
      {children}
      {empty && !failed ? <p className="ride-state">{empty}</p> : null}
    </div>
  );
}
