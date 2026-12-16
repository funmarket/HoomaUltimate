import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  RideMine,
  RideParticipationForPassenger,
  RideRequestForOwner,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi, type RideMineQuery, type RideMineResponseList } from "./api";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { RideHistoryIcon } from "./RideIcons";
import {
  destinationLabel,
  errorMessage,
  formatRideTime,
  isDriverSelectionRequest,
} from "./ride-view-model";
import { RideMineResponseCard } from "./RideRequestResponses";
import { ActiveRideRow } from "./ActiveRideRow";
import { RideMineTabs, rideMineCountLabel } from "./RideMineTabs";
import { useIdentityScope } from "../identity-scope";
import { useActiveRides } from "./useActiveRides";
import { RideDriverCardButton } from "./RideDriverCardButton";
import {
  loadRideDiscoveryPages,
  nextRideDiscoveryRefreshDelay,
  startRideLifecycleRefresh,
} from "./ride-discovery-refresh";

const EMPTY_MINE: RideMine = {
  offers: { items: [], nextCursor: null },
  requests: { items: [], nextCursor: null },
  participations: { items: [], nextCursor: null },
};

type MineCollection = keyof RideMine | "responses";

const CATEGORY_LABELS: Record<MineCollection, string> = {
  offers: "My Offers",
  requests: "My Requests",
  responses: "My Driver Responses",
  participations: "My Trips",
};

const EMPTY_RESPONSES: RideMineResponseList = { items: [], nextCursor: null };

function rideContextLabel(context: "MATCHDAY" | "GENERAL"): string {
  return context === "MATCHDAY" ? "Matchday" : "Anywhere";
}

function requestAudienceLabel(request: RideRequestForOwner): string {
  if (request.audience.scope === "GLOBAL") return "Everyone";
  if (request.audience.communities.length === 1) {
    return request.audience.communities[0]?.name ?? "One HOOMA";
  }
  return `${request.audience.communities.length} HOOMAs`;
}

function canEditOffer(offer: RideMine["offers"]["items"][number]): boolean {
  return ["OPEN", "FULL"].includes(offer.status) && Date.parse(offer.departureAt) > Date.now();
}

function canEditRequest(request: RideRequestForOwner, now = Date.now()): boolean {
  return request.status === "OPEN" && Date.parse(request.expiresAt) > now;
}

interface MinePage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

/** Appends a newly loaded page without repeating items already shown. */
function appendPage<T extends { readonly id: string }>(
  current: MinePage<T>,
  page: MinePage<T>,
): { items: T[]; nextCursor: string | null } {
  return {
    items: [
      ...current.items,
      ...page.items.filter((item) => !current.items.some((existing) => existing.id === item.id)),
    ],
    nextCursor: page.nextCursor,
  };
}

export async function fetchMineCollections(
  fetchPage: (query: RideMineQuery) => Promise<RideMine>,
  pageDepth: {
    readonly offers: number;
    readonly requests: number;
    readonly participations: number;
  },
): Promise<RideMine> {
  const items: {
    offers: RideMine["offers"]["items"][number][];
    requests: RideMine["requests"]["items"][number][];
    participations: RideMine["participations"]["items"][number][];
  } = { offers: [], requests: [], participations: [] };
  const nextCursor: {
    offers: string | null;
    requests: string | null;
    participations: string | null;
  } = {
    offers: null,
    requests: null,
    participations: null,
  };
  const cursor: { offers?: string; requests?: string; participations?: string } = {};
  const canContinue = { offers: true, requests: true, participations: true };
  const cursorKey = {
    offers: "offerCursor",
    requests: "requestCursor",
    participations: "participationCursor",
  } as const;
  const maxDepth = Math.max(pageDepth.offers, pageDepth.requests, pageDepth.participations, 1);

  for (let index = 0; index < maxDepth; index++) {
    const query: RideMineQuery = {
      limit: 20,
      ...(index > 0 && pageDepth.offers > index && canContinue.offers && cursor.offers
        ? { offerCursor: cursor.offers }
        : {}),
      ...(index > 0 && pageDepth.requests > index && canContinue.requests && cursor.requests
        ? { requestCursor: cursor.requests }
        : {}),
      ...(index > 0 &&
      pageDepth.participations > index &&
      canContinue.participations &&
      cursor.participations
        ? { participationCursor: cursor.participations }
        : {}),
    };
    const page = await fetchPage(query);
    for (const collection of ["offers", "requests", "participations"] as const) {
      if (index >= pageDepth[collection] || (index > 0 && !query[cursorKey[collection]])) continue;
      if (collection === "offers") {
        const seen = new Set(items.offers.map((row) => row.id));
        items.offers.push(...page.offers.items.filter((row) => !seen.has(row.id)));
      } else if (collection === "requests") {
        const seen = new Set(items.requests.map((row) => row.id));
        items.requests.push(...page.requests.items.filter((row) => !seen.has(row.id)));
      } else {
        const seen = new Set(items.participations.map((row) => row.id));
        items.participations.push(...page.participations.items.filter((row) => !seen.has(row.id)));
      }
      nextCursor[collection] = page[collection].nextCursor;
      canContinue[collection] = page[collection].nextCursor !== null;
      if (page[collection].nextCursor) cursor[collection] = page[collection].nextCursor;
      else delete cursor[collection];
    }
    if (
      !(["offers", "requests", "participations"] as const).some(
        (collection) => index + 1 < pageDepth[collection] && canContinue[collection],
      )
    )
      break;
  }

  return {
    offers: { items: items.offers, nextCursor: nextCursor.offers },
    requests: { items: items.requests, nextCursor: nextCursor.requests },
    participations: { items: items.participations, nextCursor: nextCursor.participations },
  };
}

const fetchResponsePages = (api: ReturnType<typeof createRideApi>, pageDepth: number) =>
  loadRideDiscoveryPages(
    (cursor) =>
      api.getMyRequestResponses({ limit: 20, ...(cursor ? { responseCursor: cursor } : {}) }),
    pageDepth,
  );

/** The member's own Rides belong to one account: a different identity gets a fresh page, never the old history. */
export function RideMinePage() {
  const scope = useIdentityScope();
  return <RideMineContent key={scope ?? "anonymous"} />;
}

function RideMineContent() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [mine, setMine] = useState<RideMine>(EMPTY_MINE);
  const [responses, setResponses] = useState<RideMineResponseList>(EMPTY_RESPONSES);
  const [responsesError, setResponsesError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingCollection, setLoadingCollection] = useState<MineCollection | null>(null);
  const pageGeneration = useRef(0);
  const loadedPages = useRef({ offers: 1, requests: 1, participations: 1, responses: 1 });
  const refreshCount = useRef(0);
  const paginationInFlight = useRef<{
    readonly generation: number;
    readonly collection: MineCollection;
    readonly promise: Promise<void>;
  } | null>(null);
  const [clock, setClock] = useState(Date.now());
  const [category, setCategory] = useState<MineCollection>("offers");
  // This page already runs the Ride lifecycle refresh below, which re-reads the active list too.
  const {
    rides: activeRides,
    truncated: activeRidesTruncated,
    refresh: refreshActiveRides,
  } = useActiveRides({ poll: false });

  const readResponseHistory = useCallback(
    async (generation: number, depth: number) => {
      try {
        const page = await fetchResponsePages(api, depth);
        if (generation !== pageGeneration.current) return;
        setResponses(page);
        setResponsesError("");
        loadedPages.current.responses = depth;
      } catch (reason) {
        if (generation !== pageGeneration.current) return;
        setResponses(EMPTY_RESPONSES);
        setResponsesError(errorMessage(reason, "Driver responses could not be loaded"));
      }
    },
    [api],
  );

  useEffect(() => {
    let active = true;
    const generation = ++pageGeneration.current;
    loadedPages.current = { offers: 1, requests: 1, participations: 1, responses: 1 };
    setLoading(true);
    setError("");
    setResponses(EMPTY_RESPONSES);
    setResponsesError("");
    void readResponseHistory(generation, 1);
    void api
      .getMyRides({ limit: 20 })
      .then((payload) => {
        if (active && generation === pageGeneration.current) setMine(payload);
      })
      .catch((reason) => {
        if (active && generation === pageGeneration.current)
          setError(protectedError(reason, errorMessage(reason, "My Rides could not be loaded")));
      })
      .finally(() => {
        if (active && generation === pageGeneration.current) setLoading(false);
      });
    return () => {
      active = false;
      pageGeneration.current++;
    };
  }, [api, protectedError, readResponseHistory]);

  useEffect(
    () =>
      startRideLifecycleRefresh(async () => {
        if (refreshCount.current > 0) return;
        refreshCount.current++;
        setRefreshing(true);
        const pendingPagination = paginationInFlight.current;
        const paginationIsCurrent = pendingPagination?.generation === pageGeneration.current;
        const requestedPages = {
          offers:
            loadedPages.current.offers +
            (paginationIsCurrent && pendingPagination?.collection === "offers" ? 1 : 0),
          requests:
            loadedPages.current.requests +
            (paginationIsCurrent && pendingPagination?.collection === "requests" ? 1 : 0),
          participations:
            loadedPages.current.participations +
            (paginationIsCurrent && pendingPagination?.collection === "participations" ? 1 : 0),
          responses:
            loadedPages.current.responses +
            (paginationIsCurrent && pendingPagination?.collection === "responses" ? 1 : 0),
        };
        const generation = ++pageGeneration.current;
        if (paginationIsCurrent) setLoadingCollection(null);
        const responseRead = readResponseHistory(generation, requestedPages.responses);
        const activeRead = refreshActiveRides();
        try {
          const mine = await fetchMineCollections((query) => api.getMyRides(query), requestedPages);
          if (generation !== pageGeneration.current) return;
          setMine(mine);
          loadedPages.current = { ...requestedPages, responses: loadedPages.current.responses };
          setError("");
          setLoading(false);
        } catch (reason) {
          if (generation === pageGeneration.current) {
            setError(protectedError(reason, "My Rides could not be refreshed"));
            setLoading(false);
          }
        } finally {
          await Promise.all([responseRead, activeRead]);
          refreshCount.current--;
          if (refreshCount.current === 0) setRefreshing(false);
        }
      }),
    [api, protectedError, readResponseHistory, refreshActiveRides],
  );

  useEffect(() => {
    const timestamps = [
      ...mine.requests.items.map((request) => request.expiresAt),
      ...responses.items.map((response) => response.request.expiresAt),
    ].filter((timestamp) => Date.parse(timestamp) > clock);
    const delay = nextRideDiscoveryRefreshDelay(timestamps, clock);
    if (delay === null) return;
    const timer = window.setTimeout(() => setClock(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [clock, mine.requests.items, responses.items]);

  async function loadMore(collection: MineCollection) {
    const cursor = collection === "responses" ? responses.nextCursor : mine[collection].nextCursor;
    if (!cursor || loadingCollection || refreshCount.current > 0) return;
    setLoadingCollection(collection);
    if (collection === "responses") setResponsesError("");
    else setError("");
    const generation = pageGeneration.current;
    const operation: {
      generation: number;
      collection: MineCollection;
      promise: Promise<void>;
    } = { generation, collection, promise: Promise.resolve() };
    const request = (async () => {
      try {
        if (collection === "responses") {
          const page = await api.getMyRequestResponses({ limit: 20, responseCursor: cursor });
          if (generation !== pageGeneration.current) return;
          setResponses((current) => appendPage(current, page));
          loadedPages.current.responses += 1;
          return;
        }
        const page = await api.getMyRides({
          limit: 20,
          [`${collection === "offers" ? "offer" : collection === "requests" ? "request" : "participation"}Cursor`]:
            cursor,
        });
        if (generation !== pageGeneration.current) return;
        setMine((current) => ({
          ...current,
          [collection]: appendPage<{ readonly id: string }>(
            current[collection],
            page[collection],
          ) as RideMine[typeof collection],
        }));
        loadedPages.current[collection] += 1;
      } catch (reason) {
        if (generation === pageGeneration.current) {
          if (collection === "responses") {
            setResponsesError(errorMessage(reason, "More driver responses could not be loaded"));
          } else {
            setError(protectedError(reason, "More Ride history could not be loaded"));
          }
        }
      } finally {
        if (paginationInFlight.current === operation) paginationInFlight.current = null;
      }
    })();
    operation.promise = request;
    paginationInFlight.current = operation;
    try {
      await request;
    } finally {
      if (generation === pageGeneration.current) setLoadingCollection(null);
    }
  }

  async function updateRequestLifecycle(
    requestId: string,
    action: "match" | "complete" | "cancel",
  ) {
    setBusyRequestId(requestId);
    setError("");
    try {
      const updated =
        action === "match"
          ? await api.matchRequest(requestId)
          : action === "complete"
            ? await api.completeRequest(requestId)
            : await api.cancelRequest(requestId);
      pageGeneration.current += 1;
      setLoadingCollection(null);
      void refreshActiveRides();
      setMine((current) => ({
        ...current,
        requests: {
          ...current.requests,
          items: current.requests.items.map((request) =>
            request.id === requestId ? updated : request,
          ),
        },
      }));
    } catch (reason) {
      setError(protectedError(reason, "Unable to update Ride request"));
    } finally {
      setBusyRequestId(null);
    }
  }

  // An active Ride is shown once, in Active Rides: still-live records leave the history lists below.
  // Nothing is removed from the data and a record returns as soon as it stops being live.
  const activeKey = new Set(activeRides.map((ride) => `${ride.role}:${ride.requestId}`));
  const visibleRequests = mine.requests.items.filter(
    (request) => !(request.status === "MATCHED" && activeKey.has(`PASSENGER:${request.id}`)),
  );
  const visibleResponses = responses.items.filter(
    (response) =>
      !(
        response.status === "ACCEPTED" &&
        response.request.status === "MATCHED" &&
        activeKey.has(`DRIVER:${response.request.id}`)
      ),
  );
  const tabs = [
    { key: "offers", count: mine.offers.items.length, more: Boolean(mine.offers.nextCursor) },
    { key: "requests", count: visibleRequests.length, more: Boolean(mine.requests.nextCursor) },
    { key: "responses", count: visibleResponses.length, more: Boolean(responses.nextCursor) },
    {
      key: "participations",
      count: mine.participations.items.length,
      more: Boolean(mine.participations.nextCursor),
    },
  ].map((tab) => ({
    ...tab,
    key: tab.key as MineCollection,
    label: CATEGORY_LABELS[tab.key as MineCollection],
  }));

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-mine">
        <header className="ride-section-header panel">
          <p className="eyebrow">MY RIDES</p>
          <h1>Your Ride activity</h1>
          <p>Your offers, requests and trips — all in one place.</p>
        </header>

        {loading ? <p className="ride-state panel">Loading My Rides...</p> : null}
        {error ? <p className="ride-state panel error">{error}</p> : null}

        {!loading ? (
          <>
            {activeRides.length > 0 ? (
              <section className="ride-home-panel panel" aria-label="Active Rides">
                <div className="ride-active-heading">
                  <p className="eyebrow">Active Rides</p>
                  <span className="ride-count-badge">
                    {rideMineCountLabel(activeRides.length, activeRidesTruncated)}
                  </span>
                </div>
                <div className="ride-active-list">
                  {activeRides.map((ride) => (
                    <ActiveRideRow
                      ride={ride}
                      key={`${ride.role}:${ride.requestId}`}
                      actions={
                        ride.role === "PASSENGER" ? (
                          <>
                            <button
                              className="ride-button"
                              type="button"
                              disabled={busyRequestId === ride.requestId}
                              data-light-action="danger"
                              onClick={() => void updateRequestLifecycle(ride.requestId, "cancel")}
                            >
                              Cancel request
                            </button>
                            <button
                              className="ride-button"
                              type="button"
                              disabled={busyRequestId === ride.requestId}
                              onClick={() =>
                                void updateRequestLifecycle(ride.requestId, "complete")
                              }
                            >
                              Mark fulfilled
                            </button>
                          </>
                        ) : undefined
                      }
                    />
                  ))}
                </div>
              </section>
            ) : null}

            <section className="ride-home-panel panel">
              <p className="eyebrow">Ride history</p>
              <RideMineTabs tabs={tabs} selected={category} onSelect={setCategory} />
              <div
                id="ride-mine-panel"
                role="tabpanel"
                aria-labelledby={`ride-mine-tab-${category}`}
              >
                {category === "offers" ? (
                  <>
                    <div className="ride-recent-list">
                      {mine.offers.items.map((offer) => (
                        <article
                          className="ride-recent-card ride-recent-card--owned"
                          key={offer.id}
                        >
                          <span className="ride-recent-card__avatar" aria-hidden="true">
                            <RideHistoryIcon />
                          </span>
                          <span className="ride-recent-card__body">
                            <strong>{destinationLabel(offer.destination)}</strong>
                            <span>
                              {rideContextLabel(offer.context)} · {offer.status} ·{" "}
                              {formatRideTime(offer.departureAt)}
                            </span>
                            <span>
                              {offer.availableSeats}/{offer.totalSeats} seats open from{" "}
                              {offer.originAreaLabel}
                            </span>
                            <span className="ride-recent-card__meta">
                              <RideCompensationBadge terms={offer.compensationTerms} />
                              <span>{offer.participationCount} passenger updates</span>
                            </span>
                            <span className="ride-recent-card__actions">
                              <a className="ride-link" href={`/rides/offers/${offer.id}`}>
                                Manage offer
                              </a>
                              {canEditOffer(offer) ? (
                                <a className="ride-link" href={`/rides/offers/${offer.id}/edit`}>
                                  Edit offer
                                </a>
                              ) : (
                                <span className="muted">Read-only</span>
                              )}
                            </span>
                          </span>
                        </article>
                      ))}
                    </div>
                    <RideMineEmpty show={!mine.offers.items.length} label="No Ride offers yet." />
                    <RideMineMore
                      collection="offers"
                      nextCursor={mine.offers.nextCursor}
                      loading={loadingCollection === "offers" || refreshing}
                      onLoad={() => void loadMore("offers")}
                    />
                  </>
                ) : null}
                {category === "requests" ? (
                  <>
                    <div className="ride-recent-list">
                      {visibleRequests.map((request) => (
                        <article
                          className="ride-recent-card ride-recent-card--request"
                          key={request.id}
                        >
                          <span className="ride-recent-card__avatar" aria-hidden="true">
                            <RideHistoryIcon />
                          </span>
                          <span className="ride-recent-card__body">
                            <strong>{destinationLabel(request.destination)}</strong>
                            <span>
                              {rideContextLabel(request.context)} ·{" "}
                              {request.status === "MATCHED" && isDriverSelectionRequest(request)
                                ? "ACTIVE RIDE"
                                : request.status}{" "}
                              · {formatRideTime(request.desiredDepartureAt)}
                            </span>
                            <span>
                              {request.passengerCount} passenger
                              {request.passengerCount === 1 ? "" : "s"} from{" "}
                              {request.pickupAreaLabel}
                            </span>
                            <span>Shared with: {requestAudienceLabel(request)}</span>
                            <span className="ride-recent-card__meta">
                              <RideCompensationBadge
                                terms={request.compensationTerms}
                                mode="request"
                              />
                            </span>
                            <span className="ride-recent-card__actions">
                              <a
                                className="ride-link"
                                href={`/rides/requests/${encodeURIComponent(request.id)}`}
                              >
                                View request
                              </a>
                              {canEditRequest(request, clock) ? (
                                <>
                                  <a
                                    className="ride-link"
                                    href={`/rides/requests/${request.id}/edit`}
                                  >
                                    Edit request
                                  </a>
                                  {isDriverSelectionRequest(request) ? null : (
                                    <button
                                      className="ride-link"
                                      type="button"
                                      disabled={busyRequestId === request.id}
                                      onClick={() =>
                                        void updateRequestLifecycle(request.id, "match")
                                      }
                                    >
                                      Mark as matched
                                    </button>
                                  )}
                                  <button
                                    className="ride-link"
                                    type="button"
                                    disabled={busyRequestId === request.id}
                                    onClick={() =>
                                      void updateRequestLifecycle(request.id, "cancel")
                                    }
                                  >
                                    Cancel request
                                  </button>
                                  <button
                                    className="ride-link"
                                    type="button"
                                    disabled={busyRequestId === request.id}
                                    onClick={() =>
                                      void updateRequestLifecycle(request.id, "complete")
                                    }
                                  >
                                    Mark fulfilled
                                  </button>
                                </>
                              ) : request.status === "MATCHED" &&
                                (Date.parse(request.expiresAt) > clock ||
                                  isDriverSelectionRequest(request)) ? (
                                <>
                                  <button
                                    className="ride-link"
                                    type="button"
                                    disabled={busyRequestId === request.id}
                                    onClick={() =>
                                      void updateRequestLifecycle(request.id, "cancel")
                                    }
                                  >
                                    Cancel request
                                  </button>
                                  <button
                                    className="ride-link"
                                    type="button"
                                    disabled={busyRequestId === request.id}
                                    onClick={() =>
                                      void updateRequestLifecycle(request.id, "complete")
                                    }
                                  >
                                    Mark fulfilled
                                  </button>
                                </>
                              ) : (
                                <span className="muted">Read-only</span>
                              )}
                            </span>
                          </span>
                        </article>
                      ))}
                    </div>
                    <RideMineEmpty
                      show={!visibleRequests.length}
                      label={
                        activeRides.some((ride) => ride.role === "PASSENGER")
                          ? "Your active Ride is shown above."
                          : "No Ride requests yet."
                      }
                    />
                    <RideMineMore
                      collection="requests"
                      nextCursor={mine.requests.nextCursor}
                      loading={loadingCollection === "requests" || refreshing}
                      onLoad={() => void loadMore("requests")}
                    />
                  </>
                ) : null}
                {category === "responses" ? (
                  <>
                    {responsesError ? (
                      <p className="ride-state panel error" role="alert">
                        {responsesError}
                      </p>
                    ) : null}
                    <div className="ride-recent-list">
                      {visibleResponses.map((response) => (
                        <RideMineResponseCard response={response} now={clock} key={response.id} />
                      ))}
                    </div>
                    <RideMineEmpty
                      show={!responsesError && !visibleResponses.length}
                      label={
                        activeRides.some((ride) => ride.role === "DRIVER")
                          ? "Your active Ride is shown above."
                          : "No responses to passenger requests yet."
                      }
                    />
                    <RideMineMore
                      collection="responses"
                      nextCursor={responses.nextCursor}
                      loading={loadingCollection === "responses" || refreshing}
                      onLoad={() => void loadMore("responses")}
                    />
                  </>
                ) : null}
                {category === "participations" ? (
                  <>
                    <div className="ride-recent-list">
                      {mine.participations.items.map((participation) => (
                        <PassengerTripCard participation={participation} key={participation.id} />
                      ))}
                    </div>
                    <RideMineEmpty
                      show={!mine.participations.items.length}
                      label="No passenger trips yet."
                    />
                    <RideMineMore
                      collection="participations"
                      nextCursor={mine.participations.nextCursor}
                      loading={loadingCollection === "participations" || refreshing}
                      onLoad={() => void loadMore("participations")}
                    />
                  </>
                ) : null}
              </div>
            </section>
          </>
        ) : null}
      </section>
    </div>
  );
}

function PassengerTripCard({
  participation,
}: {
  readonly participation: RideParticipationForPassenger;
}) {
  return (
    <div className="ride-recent-card">
      <span className="ride-recent-card__avatar" aria-hidden="true">
        <RideHistoryIcon />
      </span>
      <span className="ride-recent-card__body">
        <a href={`/rides/offers/${participation.offer.id}`}>
          <strong>{destinationLabel(participation.offer.destination)}</strong>
        </a>
        <span>
          {rideContextLabel(participation.offer.context)} · {participation.status} ·{" "}
          {formatRideTime(participation.offer.departureAt)}
        </span>
        <span>
          {participation.seatCount} seat{participation.seatCount === 1 ? "" : "s"} requested
        </span>
        <span className="ride-recent-card__meta">
          <RideCompensationBadge terms={participation.offer.compensationTerms} />
        </span>
        {participation.status === "ACCEPTED" || participation.status === "COMPLETED" ? (
          <RideDriverCardButton
            key={`${participation.requestedAt}:${participation.status}`}
            context={{ kind: "OFFER_PARTICIPATION", participationId: participation.id }}
          />
        ) : null}
      </span>
    </div>
  );
}

function RideMineEmpty({ show, label }: { readonly show: boolean; readonly label: string }) {
  return show ? <p className="ride-empty-state">{label}</p> : null;
}

function RideMineMore({
  nextCursor,
  loading,
  onLoad,
}: {
  readonly collection: string;
  readonly nextCursor: string | null;
  readonly loading: boolean;
  readonly onLoad: () => void;
}) {
  return nextCursor ? (
    <button
      className="ride-button"
      data-light-action="neutral"
      type="button"
      disabled={loading}
      onClick={onLoad}
    >
      {loading ? "Loading…" : "Load more Ride history"}
    </button>
  ) : null;
}
