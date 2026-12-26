import { useRideText } from "./use-ride-text";
import { useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import type { PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideRequestTripCard } from "./home/RideRequestTripCard";
import { RidePageHead } from "./RidePageHead";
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
        <RidePageHead title={t("riders")} body={t("requestsBody")} backTo="/rides">
          <Link className="ride-head__action" to={`/rides/request${contextQuery(context)}`}>
            {t("requestRide")}
          </Link>
        </RidePageHead>
        {loading ? <p className="ride-state">{t("loadingRequests")}</p> : null}
        {error ? (
          <p className="ride-state error">{language === "en" ? error : t("activityUnavailable")}</p>
        ) : null}
        <div className="ride-list">
          {items.map((item) => (
            <RideRequestTripCard key={item.id} request={item} />
          ))}
        </div>
        {!loading && !items.length ? <p className="ride-state">{t("noPublicRequests")}</p> : null}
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
