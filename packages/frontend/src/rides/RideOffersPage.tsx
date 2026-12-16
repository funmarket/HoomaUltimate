import { useRideText } from "./use-ride-text";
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
  const { t, language } = useRideText();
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
          eyebrow={t("offers")}
          title={t("drivers")}
          body={t("offersBody")}
          actionHref={`/rides/offers/new${scopedQuery}`}
          actionLabel={t("offerRide")}
        />
        {loading ? <p className="ride-state panel">{t("loadingOffers")}</p> : null}
        {error ? (
          <p className="ride-state panel error">
            {language === "en" ? error : t("activityUnavailable")}
          </p>
        ) : null}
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
            {loadingMore ? t("loading") : t("moreOffers")}
          </button>
        ) : null}
        {!loading && !error && !offers.length ? (
          <p className="ride-state panel muted">{t("noOffers")}</p>
        ) : null}
      </section>
    </div>
  );
}
