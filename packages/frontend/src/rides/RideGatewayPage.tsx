import { useRideText } from "./use-ride-text";
import { useEffect, useMemo, useState } from "react";
import type { PublicRideOffer } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideFeatureGrid } from "./RideFeatureGrid";
import { RideHomeFeeds } from "./home/RideHomeFeeds";
import { RideHomeHeader } from "./home/RideHomeHeader";
import { errorMessage } from "./ride-view-model";
import {
  keepUnexpiredRideDiscoveryItems,
  startRideDiscoveryRefresh,
} from "./ride-discovery-refresh";

const offerCutoff = (offer: PublicRideOffer) => offer.departureAt;

export function RidesPage({ context }: { readonly context?: "MATCHDAY" | "GENERAL" }) {
  return context ? <RideGatewayPage context={context} /> : <RideGatewayPage />;
}

export function RideGatewayPage({ context }: { readonly context?: "MATCHDAY" | "GENERAL" }) {
  const { t } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offers, setOffers] = useState<readonly PublicRideOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const initial = new AbortController();
    let initialPending = false;
    // One Ride is shown; the next two take its place as soon as it has left.
    const query = { limit: 3, ...(context ? { context } : {}) };
    setOffers([]);
    setLoading(true);
    setError("");

    async function load(signal: AbortSignal, initialRead: boolean) {
      try {
        const offerPage = await api.listOffers(query, signal);
        if (signal.aborted) return;
        const liveOffers = keepUnexpiredRideDiscoveryItems(
          offerPage.items,
          offerCutoff,
          Date.now(),
        );
        setOffers(liveOffers);
        setError("");
        refresh.updateCutoffs(liveOffers.map(offerCutoff));
      } catch (reason) {
        if (!signal.aborted)
          setError(
            errorMessage(
              reason,
              initialRead
                ? "Ride home could not be loaded"
                : "Ride activity could not be refreshed",
            ),
          );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    const refresh = startRideDiscoveryRefresh(
      (signal) => {
        const now = Date.now();
        setOffers((current) => keepUnexpiredRideDiscoveryItems(current, offerCutoff, now));
        initial.abort();
        initialPending = false;
        return load(signal, false);
      },
      () => {
        initial.abort();
        initialPending = false;
      },
      () => initialPending,
    );
    if (document.visibilityState !== "hidden") {
      initialPending = true;
      refresh.reschedule();
      void load(initial.signal, true).finally(() => {
        initialPending = false;
        refresh.reschedule();
      });
    }
    return () => {
      initial.abort();
      refresh.dispose();
    };
  }, [api, context]);

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-home">
        <RideHomeHeader {...(context ? { context } : {})} />
        <RideFeatureGrid {...(context ? { context } : {})} />
        {loading ? <p className="ride-state panel">{t("loadingActivity")}</p> : null}
        {error ? <p className="ride-state panel error">{t("activityUnavailable")}</p> : null}
        <RideHomeFeeds
          context={context}
          offer={offers[0]}
          loading={loading}
          photoUrl={api.offerPhotoUrl}
        />
      </section>
    </div>
  );
}
