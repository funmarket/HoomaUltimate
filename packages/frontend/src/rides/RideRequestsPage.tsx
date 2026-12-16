import { useCallback, useMemo } from "react";
import type { PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideSectionHeader } from "./RideSectionHeader";
import { contextQuery, rideContextFromQuery } from "./RideContextSelector";
import { destinationLabel, formatRideTime } from "./ride-view-model";
import { useRideDiscoveryList } from "./useRideDiscoveryList";

const cutoffOf = (item: PublicRideRequest) => item.expiresAt;

export function RideRequestsPage() {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const context = rideContextFromQuery();
  const readPage = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      api.listRequests(
        { limit: 30, ...(cursor ? { cursor } : {}), ...(context ? { context: context } : {}) },
        signal,
      ),
    [api, context],
  );
  const {
    items,
    cursor,
    loadingMore: busy,
    loadMore: more,
    loading,
    refreshing,
    error,
  } = useRideDiscoveryList(readPage, cutoffOf, "requests");
  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RideSectionHeader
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
