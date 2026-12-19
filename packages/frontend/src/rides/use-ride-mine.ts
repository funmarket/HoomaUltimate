import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RideMine } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi, type RideMineResponseList } from "./api";
import { errorMessage } from "./ride-view-model";
import { useActiveRides } from "./useActiveRides";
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

function fetchMineCollection<K extends keyof RideMine>(
  collection: K,
  pageDepth: number,
  fetchPage: (cursor?: string) => Promise<RideMine>,
): Promise<RideMine[K]> {
  return loadRideDiscoveryPages<RideMine[K]["items"][number]>(
    async (cursor) => (await fetchPage(cursor))[collection],
    pageDepth,
  ) as Promise<RideMine[K]>;
}

const fetchResponsePages = (api: ReturnType<typeof createRideApi>, pageDepth: number) =>
  loadRideDiscoveryPages(
    (cursor) =>
      api.getMyRequestResponses({ limit: 20, ...(cursor ? { responseCursor: cursor } : {}) }),
    pageDepth,
  );

/** The member's own Rides belong to one account: a different identity gets a fresh page, never the old history. */

export function useRideMine() {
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
          const [offers, requests, participations] = await Promise.all([
            fetchMineCollection("offers", requestedPages.offers, (cursor) =>
              api.getMyRides({ limit: 20, ...(cursor ? { offerCursor: cursor } : {}) }),
            ),
            fetchMineCollection("requests", requestedPages.requests, (cursor) =>
              api.getMyRides({ limit: 20, ...(cursor ? { requestCursor: cursor } : {}) }),
            ),
            fetchMineCollection("participations", requestedPages.participations, (cursor) =>
              api.getMyRides({ limit: 20, ...(cursor ? { participationCursor: cursor } : {}) }),
            ),
          ]);
          if (generation !== pageGeneration.current) return;
          setMine({ offers, requests, participations });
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

  return {
    transport,
    protectedError,
    api,
    mine,
    setMine,
    responses,
    setResponses,
    responsesError,
    setResponsesError,
    loading,
    setLoading,
    error,
    setError,
    busyRequestId,
    setBusyRequestId,
    refreshing,
    setRefreshing,
    loadingCollection,
    setLoadingCollection,
    pageGeneration,
    loadedPages,
    refreshCount,
    paginationInFlight,
    clock,
    setClock,
    category,
    setCategory,
    readResponseHistory,
    loadMore,
    updateRequestLifecycle,
    activeKey,
    visibleRequests,
    visibleResponses,
    tabs,
    activeRides,
    activeRidesTruncated,
    refreshActiveRides,
  };
}

export type RideMineDraft = ReturnType<typeof useRideMine>;
