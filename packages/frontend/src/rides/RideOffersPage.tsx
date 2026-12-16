import { useCallback, useMemo } from "react";
import type { PublicRideOffer } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideOfferCard } from "./RideOfferCard";
import { contextQuery, rideContextFromQuery } from "./RideContextSelector";
import { RideSectionHeader } from "./RideSectionHeader";
import { useRideDiscoveryList } from "./useRideDiscoveryList";

const cutoffOf = (item: PublicRideOffer) => item.departureAt;

export function RideOffersPage() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const rideContext = rideContextFromQuery();
  const readPage = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      api.listOffers(
        {
          limit: 30,
          ...(cursor ? { cursor } : {}),
          ...(rideContext ? { context: rideContext } : {}),
        },
        signal,
      ),
    [api, rideContext],
  );
  const {
    items: offers,
    cursor: nextCursor,
    loadingMore,
    loadMore,
    loading,
    refreshing,
    error,
  } = useRideDiscoveryList(readPage, cutoffOf, "offers");
  const scopedQuery = contextQuery(rideContext);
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
            disabled={loadingMore || refreshing}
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
