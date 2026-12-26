import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { PublicRideOffer, PublicRideRequest, RideContext } from "@hooma/contracts/rides";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import { createRideApi } from "../api";
import { contextQuery } from "../RideContextSelector";
import { RideOfferCard } from "../RideOfferCard";
import { RideTabs, rideTabPanel } from "../RideTabs";
import { useRideText } from "../use-ride-text";
import { RideRequestTripCard } from "../card/RideRequestTripCard";
import { useNextRide } from "./useNextRide";

type Feed = "offers" | "requests";
const TABS_ID = "ride-home-feed";
const offerCutoff = (offer: PublicRideOffer) => offer.departureAt;
const requestCutoff = (request: PublicRideRequest) => request.expiresAt;
/** One Ride is shown; the next two take its place as soon as it has left. */
const nextRides = (context: RideContext | undefined) => ({
  limit: 3,
  ...(context ? { context } : {}),
});

/**
 * What is happening now, one list at a time: Rides leaving soon first, people looking for a seat
 * beside it. Only the chosen list is read, and its full list is one tap away.
 */
export function RideHomeFeeds({ context }: { readonly context: RideContext | undefined }) {
  const { t } = useRideText();
  const [feed, setFeed] = useState<Feed>("offers");
  return (
    <section className="ride-home-feed">
      <div className="ride-home-feed__head">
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
        <Link
          className="ride-link"
          to={`/rides/${feed}${contextQuery(context)}`}
          aria-describedby={`${TABS_ID}-tab-${feed}`}
        >
          {t("viewAll")}
        </Link>
      </div>
      <div {...rideTabPanel(TABS_ID, feed)}>
        {feed === "offers" ? <NextOffer context={context} /> : <NextRequest context={context} />}
      </div>
    </section>
  );
}

function NextOffer({ context }: { readonly context: RideContext | undefined }) {
  const { t } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const read = useCallback(
    (signal: AbortSignal) => api.listOffers(nextRides(context), signal),
    [api, context],
  );
  const { next, loading, failed } = useNextRide(read, offerCutoff);
  return (
    <FeedState loading={loading} failed={failed} empty={next ? null : t("noOffers")}>
      {next ? <RideOfferCard offer={next} photoUrl={api.offerPhotoUrl(next.id)} /> : null}
    </FeedState>
  );
}

function NextRequest({ context }: { readonly context: RideContext | undefined }) {
  const { t } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const read = useCallback(
    (signal: AbortSignal) => api.listRequests(nextRides(context), signal),
    [api, context],
  );
  const { next, loading, failed } = useNextRide(read, requestCutoff);
  return (
    <FeedState loading={loading} failed={failed} empty={next ? null : t("noPublicRequests")}>
      {next ? <RideRequestTripCard request={next} /> : null}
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
    <>
      {failed ? <p className="ride-state error">{t("activityUnavailable")}</p> : null}
      {children}
      {empty && !failed ? <p className="ride-state">{empty}</p> : null}
    </>
  );
}
