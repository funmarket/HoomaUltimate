import { useRideText } from "./use-ride-text";
import { useEffect, useMemo, useState } from "react";
import type { PublicRideOffer, PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { createRideApi } from "./api";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { contextQuery } from "./RideContextSelector";
import { RideFeatureGrid } from "./RideFeatureGrid";
import { RideCarPlusIcon, RideHistoryIcon } from "./RideIcons";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";
import { startRideDiscoveryRefresh } from "./ride-discovery-refresh";

export function RidesPage({ context }: { readonly context?: "MATCHDAY" | "GENERAL" }) {
  return context ? <RideGatewayPage context={context} /> : <RideGatewayPage />;
}

export function RideGatewayPage({ context }: { readonly context?: "MATCHDAY" | "GENERAL" }) {
  const { t } = useRideText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offers, setOffers] = useState<PublicRideOffer[]>([]);
  const [requests, setRequests] = useState<PublicRideRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [offerError, setOfferError] = useState("");
  const [requestError, setRequestError] = useState("");
  const copy = heroCopy(context);

  useEffect(() => {
    const initial = new AbortController();
    let initialPending = false;
    const query = { limit: 3, ...(context ? { context } : {}) };
    setOffers([]);
    setRequests([]);
    setLoading(true);
    setOfferError("");
    setRequestError("");

    async function load(signal: AbortSignal, initialRead: boolean) {
      const [offerResult, requestResult] = await Promise.allSettled([
        api.listOffers(query, signal),
        api.listRequests(query, signal),
      ]);
      if (signal.aborted) return;
      if (offerResult.status === "fulfilled") {
        setOffers(offerResult.value.items);
        setOfferError("");
      } else {
        setOfferError(
          errorMessage(
            offerResult.reason,
            initialRead ? "Ride offers could not be loaded" : "Ride offers could not be refreshed",
          ),
        );
      }
      if (requestResult.status === "fulfilled") {
        setRequests(requestResult.value.items);
        setRequestError("");
      } else {
        setRequestError(
          errorMessage(
            requestResult.reason,
            initialRead
              ? "Ride requests could not be loaded"
              : "Ride requests could not be refreshed",
          ),
        );
      }
      refresh.updateCutoffs([
        ...(offerResult.status === "fulfilled"
          ? offerResult.value.items.map((offer) => offer.departureAt)
          : offers.map((offer) => offer.departureAt)),
        ...(requestResult.status === "fulfilled"
          ? requestResult.value.items.map((request) => request.expiresAt)
          : requests.map((request) => request.expiresAt)),
      ]);
      {
        if (!signal.aborted) setLoading(false);
      }
    }

    const refresh = startRideDiscoveryRefresh(
      (signal) => {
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
        <RidePageBannerActions copy={copy} />
      </div>
      <div className="hooma-lane--nav">
        <RideFeatureGrid {...(context ? { context } : {})} />
      </div>

      {loading ? (
        <div className="hooma-lane--content">
          <p className="ride-state panel">{t("loadingActivity")}</p>
        </div>
      ) : null}
      <div className="hooma-lane--content">
        {offerError ? (
          <p className="ride-state panel error" role="alert">
            {offerError}{" "}
            <button
              className="ride-button"
              type="button"
              onClick={() =>
                void api
                  .listOffers({ limit: 3, ...(context ? { context } : {}) })
                  .then((page) => {
                    setOffers(page.items);
                    setOfferError("");
                  })
                  .catch((reason) =>
                    setOfferError(errorMessage(reason, "Ride offers could not be refreshed")),
                  )
              }
            >
              {t("retryOffers")}
            </button>
          </p>
        ) : null}
        <RideRecentOffers
          context={context}
          offers={offers}
          loading={loading}
          photoUrl={api.offerPhotoUrl}
        />
      </div>
      <div className="hooma-lane--content">
        {requestError ? (
          <p className="ride-state panel error" role="alert">
            {requestError}{" "}
            <button
              className="ride-button"
              type="button"
              onClick={() =>
                void api
                  .listRequests({ limit: 3, ...(context ? { context } : {}) })
                  .then((page) => {
                    setRequests(page.items);
                    setRequestError("");
                  })
                  .catch((reason) =>
                    setRequestError(errorMessage(reason, "Ride requests could not be refreshed")),
                  )
              }
            >
              {t("retryRequests")}
            </button>
          </p>
        ) : null}
        <RideRecentRequests context={context} requests={requests} loading={loading} />
      </div>
    </section>
  );
}

function RidePageBannerActions({ copy }: { readonly copy: ReturnType<typeof heroCopy> }) {
  const { t } = useRideText();
  const scopedQuery = contextQuery(copy.context);
  return (
    <nav className="page-banner__actions page-banner__actions--ride" aria-label={t("actions")}>
      <a className="hooma-outline-control ride-banner-action" href={`/rides/offers${scopedQuery}`}>
        {t("browseOffers")}
      </a>
      <a className="hooma-outline-control ride-banner-action" href="/rides/mine">
        {t("myRides")}
      </a>
    </nav>
  );
}

function RideRecentOffers({
  context,
  offers,
  loading,
  photoUrl,
}: {
  readonly context: "MATCHDAY" | "GENERAL" | undefined;
  readonly offers: readonly PublicRideOffer[];
  readonly loading: boolean;
  readonly photoUrl: (offerId: string) => string;
}) {
  const { t, language } = useRideText();
  const scopedQuery = contextQuery(context);
  return (
    <section className="ride-home-panel panel">
      <RidePanelHeading
        eyebrow={t("offers")}
        actionHref={`/rides/offers${scopedQuery}`}
        actionLabel={t("viewAll")}
      />
      <div className="ride-recent-list">
        {offers.map((offer) => (
          <a className="ride-recent-card" href={`/rides/offers/${offer.id}`} key={offer.id}>
            <span className="ride-recent-card__media" aria-label={t("vehiclePhoto")}>
              {offer.hasVehiclePhoto ? (
                <img src={photoUrl(offer.id)} alt={t("vehicle")} />
              ) : (
                <RideCarPlusIcon />
              )}
            </span>
            <span className="ride-recent-card__body">
              <strong>{destinationLabel(offer.destination)}</strong>
              <span dir="auto">{t("from", { area: offer.originAreaLabel })}</span>
              <span>{formatRideTime(offer.departureAt, language)}</span>
              <span className="ride-recent-card__meta">
                <span>
                  {t(offer.availableSeats === 1 ? "seatOne" : "seats", {
                    count: offer.availableSeats,
                  })}
                </span>
                <RideCompensationBadge terms={offer.compensationTerms} translate={t} />
              </span>
            </span>
          </a>
        ))}
      </div>
      {!loading && !offers.length ? <p className="ride-empty-state">{t("noOffers")}</p> : null}
    </section>
  );
}

function RideRecentRequests({
  context,
  requests,
  loading,
}: {
  readonly context: "MATCHDAY" | "GENERAL" | undefined;
  readonly requests: readonly PublicRideRequest[];
  readonly loading: boolean;
}) {
  const { t, language } = useRideText();
  const scopedQuery = contextQuery(context);
  return (
    <section className="ride-home-panel panel">
      <RidePanelHeading
        eyebrow={t("requests")}
        actionHref={`/rides/requests${scopedQuery}`}
        actionLabel={t("viewAll")}
      />
      <div className="ride-recent-list">
        {requests.map((requestItem) => (
          <a
            className="ride-recent-card ride-recent-card--request"
            href={`/rides/requests/${encodeURIComponent(requestItem.id)}`}
            key={requestItem.id}
          >
            <span className="ride-recent-card__avatar" aria-hidden="true">
              <RideHistoryIcon />
            </span>
            <span className="ride-recent-card__body">
              <strong>{destinationLabel(requestItem.destination)}</strong>
              <span dir="auto">{t("pickup", { area: requestItem.pickupAreaLabel })}</span>
              <span>{formatRideTime(requestItem.desiredDepartureAt, language)}</span>
              <span className="ride-recent-card__meta">
                <span>
                  {t(requestItem.passengerCount === 1 ? "passengerOne" : "passengers", {
                    count: requestItem.passengerCount,
                  })}
                </span>
                <RideCompensationBadge
                  terms={requestItem.compensationTerms}
                  mode="request"
                  translate={t}
                />
              </span>
            </span>
          </a>
        ))}
      </div>
      {!loading && !requests.length ? <p className="ride-empty-state">{t("noRequests")}</p> : null}
    </section>
  );
}

function RidePanelHeading({
  eyebrow,
  actionHref,
  actionLabel,
}: {
  readonly eyebrow: string;
  readonly actionHref: string;
  readonly actionLabel: string;
}) {
  return (
    <div className="ride-home-panel__header">
      <p className="eyebrow">{eyebrow}</p>
      <a className="ride-link" href={actionHref}>
        {actionLabel}
      </a>
    </div>
  );
}

function heroCopy(context: "MATCHDAY" | "GENERAL" | undefined) {
  if (context === "MATCHDAY") {
    return {
      subhead: "Going to the match solo? Why?",
      support: "See who's on your route — or if you've got a spare seat, bring someone along.",
      context: "MATCHDAY" as const,
    };
  }
  if (context === "GENERAL") {
    return {
      subhead: "Heading somewhere? See who's going your way.",
      support: "Airport, work, school, home or another city — travel together.",
      context: "GENERAL" as const,
    };
  }
  return {
    subhead: "Going somewhere solo? Why?",
    support: "See who's on your route — or if you've got a spare seat, bring someone along.",
    context: undefined,
  };
}
