import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRideOffer, PublicRideRequest } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import { createRideApi } from "./api";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { contextQuery } from "./RideContextSelector";
import { RideFeatureGrid } from "./RideFeatureGrid";
import { RideBrowseIcon, RideCarPlusIcon, RideHistoryIcon, RideMapPinIcon } from "./RideIcons";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";
import { nextRideDiscoveryRefreshDelay, startRideLifecycleRefresh } from "./ride-discovery-refresh";

export function RidesPage({ context }: { readonly context?: "MATCHDAY" | "GENERAL" }) {
  return context ? <RideGatewayPage context={context} /> : <RideGatewayPage />;
}

export function RideGatewayPage({ context }: { readonly context?: "MATCHDAY" | "GENERAL" }) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [offers, setOffers] = useState<PublicRideOffer[]>([]);
  const [requests, setRequests] = useState<PublicRideRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refreshGeneration = useRef(0);
  const copy = heroCopy(context);

  useEffect(() => {
    let active = true;
    const generation = ++refreshGeneration.current;
    setLoading(true);
    setError("");
    const query = { limit: 3, ...(context ? { context } : {}) };
    void Promise.all([api.listOffers(query), api.listRequests(query)])
      .then(([offerPage, requestPage]) => {
        if (!active || generation !== refreshGeneration.current) return;
        setOffers(offerPage.items);
        setRequests(requestPage.items);
      })
      .catch((reason) => {
        if (active && generation === refreshGeneration.current)
          setError(errorMessage(reason, "Ride home could not be loaded"));
      })
      .finally(() => {
        if (active && generation === refreshGeneration.current) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, context]);

  useEffect(
    () =>
      startRideLifecycleRefresh(async () => {
        const generation = ++refreshGeneration.current;
        const query = { limit: 3, ...(context ? { context } : {}) };
        try {
          const [offerPage, requestPage] = await Promise.all([
            api.listOffers(query),
            api.listRequests(query),
          ]);
          if (generation !== refreshGeneration.current) return;
          setOffers(offerPage.items);
          setRequests(requestPage.items);
          setError("");
          setLoading(false);
        } catch (reason) {
          if (generation === refreshGeneration.current) {
            setError(errorMessage(reason, "Ride activity could not be refreshed"));
            setLoading(false);
          }
        }
      }),
    [api, context],
  );

  useEffect(() => {
    const delay = nextRideDiscoveryRefreshDelay([
      ...offers.map((offer) => offer.departureAt),
      ...requests.map((request) => request.expiresAt),
    ]);
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      const generation = ++refreshGeneration.current;
      const query = { limit: 3, ...(context ? { context } : {}) };
      void Promise.all([api.listOffers(query), api.listRequests(query)])
        .then(([offerPage, requestPage]) => {
          if (generation !== refreshGeneration.current) return;
          setOffers(offerPage.items);
          setRequests(requestPage.items);
          setLoading(false);
        })
        .catch((reason) => {
          if (generation === refreshGeneration.current) {
            setError(errorMessage(reason, "Ride activity could not be refreshed"));
            setLoading(false);
          }
        });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [api, context, offers, requests]);

  return (
    <section className="ride-page ride-gateway">
      <PageBanner placementId="RIDE_TOP" className="page-banner--ride" />
      <div className="hooma-lane--content">
        <RidePageBannerActions copy={copy} />
      </div>
      <div className="hooma-lane--nav">
        <RideFeatureGrid />
      </div>

      {loading ? (
        <div className="hooma-lane--content">
          <p className="ride-state panel">Loading Ride activity...</p>
        </div>
      ) : null}
      {error ? (
        <div className="hooma-lane--content">
          <p className="ride-state panel error">Ride activity unavailable. Try again shortly.</p>
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <RideRecentOffers
          context={context}
          offers={offers}
          loading={loading}
          photoUrl={api.offerPhotoUrl}
        />
      </div>
      <div className="hooma-lane--content">
        <RideRecentRequests context={context} requests={requests} loading={loading} />
      </div>
    </section>
  );
}

function RidePageBannerActions({ copy }: { readonly copy: ReturnType<typeof heroCopy> }) {
  const scopedQuery = contextQuery(copy.context);
  return (
    <nav className="page-banner__actions page-banner__actions--ride" aria-label="Ride actions">
      <a
        className="hooma-outline-control ride-banner-action ride-banner-action--wide"
        href={`/rides/request${scopedQuery}`}
      >
        <RideMapPinIcon />
        <span>Request a Ride</span>
      </a>
      <a className="hooma-outline-control ride-banner-action" href={`/rides/offers${scopedQuery}`}>
        <RideBrowseIcon />
        <span>Browse Offers</span>
      </a>
      <a
        className="hooma-outline-control ride-banner-action"
        href={`/rides/offers/new${scopedQuery}`}
      >
        <RideCarPlusIcon />
        <span>Offer Seats</span>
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
  const scopedQuery = contextQuery(context);
  return (
    <section className="ride-home-panel panel">
      <RidePanelHeading
        eyebrow="RIDE OFFERS"
        actionHref={`/rides/offers${scopedQuery}`}
        actionLabel="View all"
      />
      <div className="ride-recent-list">
        {offers.map((offer) => (
          <a className="ride-recent-card" href={`/rides/offers/${offer.id}`} key={offer.id}>
            <span className="ride-recent-card__media" aria-label="Vehicle photo">
              {offer.hasVehiclePhoto ? (
                <img src={photoUrl(offer.id)} alt="Ride vehicle" />
              ) : (
                <RideCarPlusIcon />
              )}
            </span>
            <span className="ride-recent-card__body">
              <strong>{destinationLabel(offer.destination)}</strong>
              <span>From {offer.originAreaLabel}</span>
              <span>{formatRideTime(offer.departureAt)}</span>
              <span className="ride-recent-card__meta">
                <span>{offer.availableSeats} seats</span>
                <RideCompensationBadge terms={offer.compensationTerms} />
              </span>
            </span>
          </a>
        ))}
      </div>
      {!loading && !offers.length ? (
        <p className="ride-empty-state">No public Ride offers are available yet.</p>
      ) : null}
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
  const scopedQuery = contextQuery(context);
  return (
    <section className="ride-home-panel panel">
      <RidePanelHeading
        eyebrow="RIDE REQUESTS"
        actionHref={`/rides/requests${scopedQuery}`}
        actionLabel="View all"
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
              <span>Pickup: {requestItem.pickupAreaLabel}</span>
              <span>{formatRideTime(requestItem.desiredDepartureAt)}</span>
              <span className="ride-recent-card__meta">
                <span>
                  {requestItem.passengerCount} passenger
                  {requestItem.passengerCount === 1 ? "" : "s"}
                </span>
                <RideCompensationBadge terms={requestItem.compensationTerms} mode="request" />
              </span>
            </span>
          </a>
        ))}
      </div>
      {!loading && !requests.length ? (
        <p className="ride-empty-state">No public Ride requests yet.</p>
      ) : null}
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
