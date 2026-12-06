import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideSectionHeader } from "./RideSectionHeader";
import { contextQuery, rideContextFromQuery } from "./RideContextSelector";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";
import {
  loadRideDiscoveryPages,
  nextRideDiscoveryRefreshDelay,
  startRideLifecycleRefresh,
} from "./ride-discovery-refresh";

export function RideRequestsPage() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [items, setItems] = useState<PublicRideRequest[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const pageGeneration = useRef(0);
  const loadedPages = useRef(1);
  const refreshCount = useRef(0);
  const paginationInFlight = useRef<{
    readonly generation: number;
    readonly promise: Promise<void>;
  } | null>(null);
  const context = rideContextFromQuery();
  useEffect(() => {
    let active = true;
    const generation = ++pageGeneration.current;
    loadedPages.current = 1;
    setBusy(false);
    void api
      .listRequests({ limit: 30, ...(context ? { context } : {}) })
      .then((page) => {
        if (active && generation === pageGeneration.current) {
          setItems(page.items);
          setCursor(page.nextCursor);
        }
      })
      .catch((reason) => {
        if (active && generation === pageGeneration.current)
          setError(errorMessage(reason, "Ride requests could not be loaded"));
      })
      .finally(() => {
        if (active && generation === pageGeneration.current) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, context]);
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
        if (paginationIsCurrent) setBusy(false);
        try {
          const page = await loadRideDiscoveryPages(
            (cursor) =>
              api.listRequests({
                limit: 30,
                ...(cursor ? { cursor } : {}),
                ...(context ? { context } : {}),
              }),
            requestedPageDepth,
          );
          if (generation !== pageGeneration.current) return;
          setItems(page.items);
          setCursor(page.nextCursor);
          loadedPages.current = requestedPageDepth;
          setError("");
          setLoading(false);
        } catch (reason) {
          if (generation === pageGeneration.current) {
            setError(errorMessage(reason, "Ride requests could not be refreshed"));
            setLoading(false);
          }
        } finally {
          refreshCount.current--;
          if (refreshCount.current === 0) setRefreshing(false);
        }
      }),
    [api, context],
  );
  useEffect(() => {
    const delay = nextRideDiscoveryRefreshDelay(items.map((item) => item.expiresAt));
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      if (refreshCount.current > 0) return;
      refreshCount.current++;
      setRefreshing(true);
      const paginationIsCurrent = paginationInFlight.current?.generation === pageGeneration.current;
      const requestedPageDepth = loadedPages.current + (paginationIsCurrent ? 1 : 0);
      const generation = ++pageGeneration.current;
      if (paginationIsCurrent) setBusy(false);
      void (async () => {
        try {
          const page = await loadRideDiscoveryPages(
            (cursor) =>
              api.listRequests({
                limit: 30,
                ...(cursor ? { cursor } : {}),
                ...(context ? { context } : {}),
              }),
            requestedPageDepth,
          );
          if (generation !== pageGeneration.current) return;
          setItems(page.items);
          setCursor(page.nextCursor);
          loadedPages.current = requestedPageDepth;
          setError("");
          setLoading(false);
        } catch (reason) {
          if (generation === pageGeneration.current) {
            setError(errorMessage(reason, "Ride requests could not be refreshed"));
            setLoading(false);
          }
        } finally {
          refreshCount.current--;
          if (refreshCount.current === 0) setRefreshing(false);
        }
      })();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [api, context, items]);
  async function more() {
    if (!cursor || busy || refreshCount.current > 0) return;
    setBusy(true);
    const generation = pageGeneration.current;
    const operation: { generation: number; promise: Promise<void> } = {
      generation,
      promise: Promise.resolve(),
    };
    const request = (async () => {
      try {
        const page = await api.listRequests({ limit: 30, cursor, ...(context ? { context } : {}) });
        if (generation !== pageGeneration.current) return;
        setItems((current) => [
          ...current,
          ...page.items.filter((item) => !current.some((existing) => existing.id === item.id)),
        ]);
        setCursor(page.nextCursor);
        loadedPages.current += 1;
      } catch (reason) {
        if (generation === pageGeneration.current)
          setError(errorMessage(reason, "More Ride requests could not be loaded"));
      } finally {
        if (paginationInFlight.current === operation) paginationInFlight.current = null;
      }
    })();
    operation.promise = request;
    paginationInFlight.current = operation;
    try {
      await request;
    } finally {
      if (generation === pageGeneration.current) setBusy(false);
    }
  }
  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RideSectionHeader
          showDriveBackLink
          eyebrow="RIDE REQUESTS"
          title="People looking for a Ride"
          body="Browse active public requests. Exact pickup locations remain private."
          actionHref={`/rides/request${contextQuery(context)}`}
          actionLabel="Request a Ride"
        />
        {loading ? <p className="ride-state panel">Loading Ride requests…</p> : null}
        {error ? <p className="ride-state panel error">{error}</p> : null}
        <div className="ride-recent-list">
          {items.map((item) => (
            <a
              className="ride-recent-card"
              href={`/rides/requests/${encodeURIComponent(item.id)}`}
              key={item.id}
            >
              <span className="ride-recent-card__body">
                <strong>{destinationLabel(item.destination)}</strong>
                <span>Pickup: {item.pickupAreaLabel}</span>
                <span>{formatRideTime(item.desiredDepartureAt)}</span>
                <span>
                  {item.passengerCount} passenger{item.passengerCount === 1 ? "" : "s"}
                </span>
              </span>
            </a>
          ))}
        </div>
        {!loading && !items.length ? (
          <p className="ride-state panel">No public Ride requests are available.</p>
        ) : null}
        {cursor ? (
          <button
            className="ride-button"
            type="button"
            disabled={busy || refreshing}
            onClick={() => void more()}
          >
            {busy ? "Loading…" : "Load more requests"}
          </button>
        ) : null}
      </section>
    </div>
  );
}
