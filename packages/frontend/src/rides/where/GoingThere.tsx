import { useCallback, useMemo } from "react";
import type { PublicRideOffer, RideContext } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../../context";
import { createRideApi } from "../api";
import { RideOfferCard } from "../RideOfferCard";
import { useRideDiscoveryList } from "../useRideDiscoveryList";
import { useRideText } from "../use-ride-text";

const cutoffOf = (offer: PublicRideOffer) => offer.departureAt;

/** The open Rides to one destination: around its point, or to the place itself when it has none. */
export function GoingThere({
  context,
  placeId,
  latitude,
  longitude,
}: {
  readonly context: RideContext | undefined;
  readonly placeId?: string;
  readonly latitude?: number;
  readonly longitude?: number;
}) {
  const { t } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const readPage = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      api.listOffers(
        {
          limit: 10,
          ...(cursor ? { cursor } : {}),
          ...(context ? { context } : {}),
          ...(placeId ? { destinationPlaceId: placeId } : {}),
          ...(latitude !== undefined && longitude !== undefined
            ? { near: { latitude, longitude } }
            : {}),
        },
        signal,
      ),
    [api, context, latitude, longitude, placeId],
  );
  const { items, cursor, loading, loadingMore, refreshing, error, loadMore } = useRideDiscoveryList(
    readPage,
    cutoffOf,
    "offers",
  );

  return (
    <>
      <h2 className="ride-heading">{t("goingThere")}</h2>
      {loading ? <p className="ride-state">{t("loadingOffers")}</p> : null}
      {error ? <p className="ride-state error">{t("activityUnavailable")}</p> : null}
      {!loading && !error && !items.length ? (
        <p className="ride-state">{t("nobodyGoing")}</p>
      ) : null}
      {items.length ? (
        <div className="ride-list">
          {items.map((offer) => (
            <RideOfferCard key={offer.id} offer={offer} photoUrl={api.offerPhotoUrl(offer.id)} />
          ))}
        </div>
      ) : null}
      {cursor ? (
        <button
          type="button"
          className="ride-button"
          disabled={loadingMore || refreshing}
          onClick={() => void loadMore()}
        >
          {loadingMore ? t("loading") : t("moreOffers")}
        </button>
      ) : null}
    </>
  );
}
