import { Link } from "react-router-dom";
import { useRideText } from "./use-ride-text";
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
        <div className="ride-recent-list">
          {items.map((item) => (
            <Link
              className="ride-recent-card"
              to={`/rides/requests/${encodeURIComponent(item.id)}`}
              key={item.id}
            >
              <span className="ride-recent-card__body">
                <strong>{destinationLabel(item.destination)}</strong>
                <span dir="auto">{t("pickup", { area: item.pickupAreaLabel })}</span>
                <span>{formatRideTime(item.desiredDepartureAt, language)}</span>
                <span>
                  {t(item.passengerCount === 1 ? "passengerOne" : "passengers", {
                    count: item.passengerCount,
                  })}
                </span>
              </span>
            </Link>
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
