import { useRideText } from "./use-ride-text";
import { useCallback, useMemo } from "react";
import type { PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideRequestTripCard } from "./home/RideRequestTripCard";
import { RideSectionHeader } from "./RideSectionHeader";
import { contextQuery, rideContextFromQuery } from "./RideContextSelector";
import { useRideDiscoveryList } from "./useRideDiscoveryList";

const cutoffOf = (item: PublicRideRequest) => item.expiresAt;

export function RideRequestsPage() {
  const { t, language } = useRideText();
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
          eyebrow={t("requests")}
          title={t("riders")}
          body={t("requestsBody")}
          actionHref={`/rides/request${contextQuery(context)}`}
          actionLabel={t("requestRide")}
        />
        {loading ? <p className="ride-state panel">{t("loadingRequests")}</p> : null}
        {error ? (
          <p className="ride-state panel error">
            {language === "en" ? error : t("activityUnavailable")}
          </p>
        ) : null}
        <div className="ride-offer-list">
          {items.map((item) => (
            <RideRequestTripCard key={item.id} request={item} />
          ))}
        </div>
        {!loading && !items.length ? (
          <p className="ride-state panel">{t("noPublicRequests")}</p>
        ) : null}
        {cursor ? (
          <button
            className="ride-button"
            type="button"
            disabled={busy || refreshing}
            onClick={() => void more()}
          >
            {busy ? t("loading") : t("moreRequests")}
          </button>
        ) : null}
      </section>
    </div>
  );
}
