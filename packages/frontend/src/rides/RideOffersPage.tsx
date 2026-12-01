import { useEffect, useMemo, useState } from "react";
import type { PublicRideOffer } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideOfferCard } from "./RideOfferCard";
import { contextQuery, rideContextFromQuery } from "./RideContextSelector";
import { RideSectionHeader } from "./RideSectionHeader";
import { errorMessage } from "./ride-view-model";
import { nextRideDiscoveryRefreshDelay } from "./ride-discovery-refresh";

export function RideOffersPage() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offers, setOffers] = useState<PublicRideOffer[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const rideContext = rideContextFromQuery();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void api
      .listOffers({ limit: 30, ...(rideContext ? { context: rideContext } : {}) })
      .then((page) => {
        if (active) {
          setOffers(page.items);
          setNextCursor(page.nextCursor);
        }
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason, "Ride offers could not be loaded"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, rideContext]);

  useEffect(() => {
    const delay = nextRideDiscoveryRefreshDelay(offers.map((offer) => offer.departureAt));
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      void api
        .listOffers({ limit: 30, ...(rideContext ? { context: rideContext } : {}) })
        .then((page) => {
          setOffers(page.items);
          setNextCursor(page.nextCursor);
        })
        .catch((reason) => setError(errorMessage(reason, "Ride offers could not be refreshed")));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [api, offers, rideContext]);

  const scopedQuery = contextQuery(rideContext);
  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.listOffers({
        limit: 30,
        cursor: nextCursor,
        ...(rideContext ? { context: rideContext } : {}),
      });
      setOffers((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (reason) {
      setError(errorMessage(reason, "More Ride offers could not be loaded"));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RideSectionHeader
          eyebrow="RIDE OFFERS"
          title="Drivers heading out"
          body="Public Ride offers come from the Ride API. Exact meeting points stay private."
          actionHref={`/rides/offers/new${scopedQuery}`}
          actionLabel="Offer a Ride"
        />
        {loading ? <p className="ride-state panel">Loading Ride offers...</p> : null}
        {error ? <p className="ride-state panel error">{error}</p> : null}
        <div className="ride-offer-list">
          {offers.map((offer) => (
            <RideOfferCard key={offer.id} offer={offer} photoUrl={api.offerPhotoUrl(offer.id)} />
          ))}
        </div>
        {nextCursor ? (
          <button
            type="button"
            className="ride-button"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? "Loading…" : "Load more offers"}
          </button>
        ) : null}
        {!loading && !error && !offers.length ? (
          <p className="ride-state panel muted">No public Ride offers are available yet.</p>
        ) : null}
      </section>
    </div>
  );
}
