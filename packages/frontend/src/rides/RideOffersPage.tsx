import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRideOffer } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideOfferCard } from "./RideOfferCard";
import { contextQuery, rideContextFromQuery } from "./RideContextSelector";
import { RideSectionHeader } from "./RideSectionHeader";
import { errorMessage } from "./ride-view-model";
import {
  loadRideDiscoveryPages,
  nextRideDiscoveryRefreshDelay,
  startRideLifecycleRefresh,
} from "./ride-discovery-refresh";

export function RideOffersPage() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offers, setOffers] = useState<PublicRideOffer[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const pageGeneration = useRef(0);
  const loadedPages = useRef(1);
  const refreshCount = useRef(0);
  const paginationInFlight = useRef<{
    readonly generation: number;
    readonly promise: Promise<void>;
  } | null>(null);
  const rideContext = rideContextFromQuery();

  useEffect(() => {
    let active = true;
    const generation = ++pageGeneration.current;
    loadedPages.current = 1;
    setLoading(true);
    setLoadingMore(false);
    setError("");
    void api
      .listOffers({ limit: 30, ...(rideContext ? { context: rideContext } : {}) })
      .then((page) => {
        if (active && generation === pageGeneration.current) {
          setOffers(page.items);
          setNextCursor(page.nextCursor);
        }
      })
      .catch((reason) => {
        if (active && generation === pageGeneration.current)
          setError(errorMessage(reason, "Ride offers could not be loaded"));
      })
      .finally(() => {
        if (active && generation === pageGeneration.current) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, rideContext]);

  useEffect(
    () =>
      startRideLifecycleRefresh(async () => {
        if (refreshCount.current > 0) return;
        refreshCount.current++;
        setRefreshing(true);
        const paginationIsCurrent =
          paginationInFlight.current?.generation === pageGeneration.current;
        const requestedPageDepth = loadedPages.current + (paginationIsCurrent ? 1 : 0);
        const generation = ++pageGeneration.current;
        if (paginationIsCurrent) setLoadingMore(false);
        try {
          const page = await loadRideDiscoveryPages(
            (cursor) =>
              api.listOffers({
                limit: 30,
                ...(cursor ? { cursor } : {}),
                ...(rideContext ? { context: rideContext } : {}),
              }),
            requestedPageDepth,
          );
          if (generation !== pageGeneration.current) return;
          setOffers(page.items);
          setNextCursor(page.nextCursor);
          loadedPages.current = requestedPageDepth;
          setError("");
          setLoading(false);
        } catch (reason) {
          if (generation === pageGeneration.current) {
            setError(errorMessage(reason, "Ride offers could not be refreshed"));
            setLoading(false);
          }
        } finally {
          refreshCount.current--;
          if (refreshCount.current === 0) setRefreshing(false);
        }
      }),
    [api, rideContext],
  );

  useEffect(() => {
    const delay = nextRideDiscoveryRefreshDelay(offers.map((offer) => offer.departureAt));
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      if (refreshCount.current > 0) return;
      refreshCount.current++;
      setRefreshing(true);
      const paginationIsCurrent = paginationInFlight.current?.generation === pageGeneration.current;
      const requestedPageDepth = loadedPages.current + (paginationIsCurrent ? 1 : 0);
      const generation = ++pageGeneration.current;
      if (paginationIsCurrent) setLoadingMore(false);
      void (async () => {
        try {
          const page = await loadRideDiscoveryPages(
            (cursor) =>
              api.listOffers({
                limit: 30,
                ...(cursor ? { cursor } : {}),
                ...(rideContext ? { context: rideContext } : {}),
              }),
            requestedPageDepth,
          );
          if (generation !== pageGeneration.current) return;
          setOffers(page.items);
          setNextCursor(page.nextCursor);
          loadedPages.current = requestedPageDepth;
          setError("");
          setLoading(false);
        } catch (reason) {
          if (generation === pageGeneration.current) {
            setError(errorMessage(reason, "Ride offers could not be refreshed"));
            setLoading(false);
          }
        } finally {
          refreshCount.current--;
          if (refreshCount.current === 0) setRefreshing(false);
        }
      })();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [api, offers, rideContext]);

  const scopedQuery = contextQuery(rideContext);
  async function loadMore() {
    if (!nextCursor || loadingMore || refreshCount.current > 0) return;
    setLoadingMore(true);
    const generation = pageGeneration.current;
    const operation: { generation: number; promise: Promise<void> } = {
      generation,
      promise: Promise.resolve(),
    };
    const request = (async () => {
      try {
        const page = await api.listOffers({
          limit: 30,
          cursor: nextCursor,
          ...(rideContext ? { context: rideContext } : {}),
        });
        if (generation !== pageGeneration.current) return;
        setOffers((current) => [
          ...current,
          ...page.items.filter((item) => !current.some((existing) => existing.id === item.id)),
        ]);
        setNextCursor(page.nextCursor);
        loadedPages.current += 1;
      } catch (reason) {
        if (generation === pageGeneration.current)
          setError(errorMessage(reason, "More Ride offers could not be loaded"));
      } finally {
        if (paginationInFlight.current === operation) paginationInFlight.current = null;
      }
    })();
    operation.promise = request;
    paginationInFlight.current = operation;
    try {
      await request;
    } finally {
      if (generation === pageGeneration.current) setLoadingMore(false);
    }
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RideSectionHeader
          showDriveBackLink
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
