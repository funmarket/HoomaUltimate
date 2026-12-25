import { useRideText } from "./use-ride-text";
import { useEffect, useMemo, useState } from "react";
import type { PublicRideOffer, PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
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
const requestCutoff = (request: PublicRideRequest) => request.expiresAt;

export function RidesPage({ context }: { readonly context?: "MATCHDAY" | "GENERAL" }) {
  return context ? <RideGatewayPage context={context} /> : <RideGatewayPage />;
}

export function RideGatewayPage({ context }: { readonly context?: "MATCHDAY" | "GENERAL" }) {
  const { t } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offers, setOffers] = useState<readonly PublicRideOffer[]>([]);
  const [requests, setRequests] = useState<readonly PublicRideRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const initial = new AbortController();
    let initialPending = false;
    const query = { limit: 3, ...(context ? { context } : {}) };
    setOffers([]);
    setRequests([]);
    setLoading(true);
    setError("");

    async function load(signal: AbortSignal, initialRead: boolean) {
      try {
        const [offerPage, requestPage] = await Promise.all([
          api.listOffers(query, signal),
          api.listRequests(query, signal),
        ]);
        if (signal.aborted) return;
        const now = Date.now();
        const liveOffers = keepUnexpiredRideDiscoveryItems(offerPage.items, offerCutoff, now);
        const liveRequests = keepUnexpiredRideDiscoveryItems(requestPage.items, requestCutoff, now);
        setOffers(liveOffers);
        setRequests(liveRequests);
        setError("");
        refresh.updateCutoffs([...liveOffers.map(offerCutoff), ...liveRequests.map(requestCutoff)]);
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
        setRequests((current) => keepUnexpiredRideDiscoveryItems(current, requestCutoff, now));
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
    <section className="ride-page ride-gateway">
      <PageBanner placementId="RIDE_TOP" className="page-banner--ride" />
      <div className="hooma-lane--content">
        <RideHomeHeader {...(context ? { context } : {})} />
      </div>
      <div className="hooma-lane--nav">
        <RideFeatureGrid {...(context ? { context } : {})} />
      </div>

      {loading ? (
        <div className="hooma-lane--content">
          <p className="ride-state panel">{t("loadingActivity")}</p>
        </div>
      ) : null}
      {error ? (
        <div className="hooma-lane--content">
          <p className="ride-state panel error">{t("activityUnavailable")}</p>
        </div>
      ) : null}

      <div className="hooma-lane--content ride-home-feeds">
        <RideHomeFeeds
          context={context}
          offers={offers}
          requests={requests}
          loading={loading}
          photoUrl={api.offerPhotoUrl}
        />
      </div>
    </section>
  );
}
