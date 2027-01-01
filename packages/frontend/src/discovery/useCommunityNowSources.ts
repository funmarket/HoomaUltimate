import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PlayShareGroup } from "@hooma/contracts/events";
import { useHoomaFrontend } from "../context";
import { createEventApi } from "../events/api";
import { HoomaApiError, type HoomaTransport } from "../http";
import { useIdentityScope } from "../identity-scope";
import { createPitchApi } from "../pitch/api";
import { createVenuesApi } from "../venues/api";
import { createRideApi } from "../rides/api";
import { startRideDiscoveryRefresh } from "../rides/ride-discovery-refresh";
import {
  buildCommunityNowSlides,
  normalizeCommunityNowCards,
  type CommunityNowSourceItem,
} from "./community-now-model";

const MAX_TIMEOUT_MS = 2_147_000_000;

function cutoffInstant(item: CommunityNowSourceItem): number {
  const timestamp = item.kind === "RIDE_NEEDED" ? item.expiresAt : item.scheduledAt;
  return timestamp ? Date.parse(timestamp) : Infinity;
}

const SOURCES = ["play", "pitch", "ride", "venues"] as const;
export type CommunityNowSource = (typeof SOURCES)[number];

type Scope = {
  readonly accountId: string;
  readonly group: PlayShareGroup;
  readonly transport: HoomaTransport;
};

type SourceState = {
  readonly status: "loading" | "ready" | "failed";
  readonly items: readonly CommunityNowSourceItem[];
  readonly stale: boolean;
};

const initialSource: SourceState = { status: "loading", items: [], stale: false };
const initialSources: Record<CommunityNowSource, SourceState> = {
  play: initialSource,
  pitch: initialSource,
  ride: initialSource,
  venues: initialSource,
};

type Snapshot = {
  readonly scope: Scope;
  readonly sources: Record<CommunityNowSource, SourceState>;
  readonly accessDenied: boolean;
};

type Read = {
  readonly scope: Scope;
  readonly controller: AbortController;
  readonly done: Promise<boolean>;
};

const membershipRefusals = new Set([
  "PLAY_SHARE_MEMBER_REQUIRED",
  "PITCH_SHARE_TARGET_MEMBER_REQUIRED",
  "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN",
  "VENUE_SHARE_MEMBER_REQUIRED",
]);

function lostAccess(reason: unknown): boolean {
  return (
    reason instanceof HoomaApiError &&
    (reason.status === 401 || (reason.status === 403 && membershipRefusals.has(reason.code ?? "")))
  );
}

function isTransient(reason: unknown): boolean {
  return (
    reason instanceof TypeError ||
    (reason instanceof HoomaApiError &&
      (reason.status === 408 || reason.status === 429 || reason.status >= 500))
  );
}

async function readSource(
  scope: Scope,
  source: CommunityNowSource,
  signal: AbortSignal,
): Promise<CommunityNowSourceItem[]> {
  const { group, transport } = scope;
  switch (source) {
    case "play": {
      const { items } = await createEventApi(transport).sharedPlayBoard(group, signal);
      return items.map(({ startsAt, timezone, ...item }) => ({
        ...item,
        kind: "PLAY_MATCH",
        scheduledAt: startsAt,
        timeZone: timezone,
      }));
    }
    case "pitch": {
      const targetType = group.kind === "HOOMA" ? "COMMUNITY" : "ATHLETES";
      const { items } = await createPitchApi(transport).listBoardBookingCards(
        targetType,
        group.targetId,
        signal,
      );
      return items.map(({ cardId, startsAt, ...item }) => ({
        ...item,
        id: cardId,
        kind: "PITCH_RENTAL",
        scheduledAt: startsAt,
      }));
    }
    case "venues": {
      const { matches } = await createVenuesApi(transport).groupOpenMatches(
        { targetType: group.kind === "HOOMA" ? "COMMUNITY" : "ATHLETES", targetId: group.targetId },
        signal,
      );
      return matches.map((match) => ({
        kind: "VENUE_OPEN_MATCH",
        id: match.bookingId,
        listingId: match.listingId,
        title: match.title,
        placeName: match.placeName ?? null,
        coverUrl: match.coverUrl ?? null,
        scheduledAt: match.startsAt,
        endsAt: match.endsAt,
        timeZone: match.timezone,
        remaining: match.remaining,
      }));
    }
    case "ride": {
      const { items, offers = [] } = await createRideApi(transport).listCommunityBoardRequests(
        group.targetId,
        signal,
        group.kind,
      );
      const requests: CommunityNowSourceItem[] = items.map(
        ({
          id,
          destinationLabel,
          pickupAreaLabel,
          desiredDepartureAt,
          passengerCount,
          expiresAt,
        }) => ({
          id,
          kind: "RIDE_NEEDED",
          communityId: group.targetId,
          communityKind: group.kind,
          destinationLabel,
          pickupAreaLabel,
          scheduledAt: desiredDepartureAt,
          passengerCount,
          expiresAt,
        }),
      );
      return [
        ...requests,
        ...offers.map(({ departureAt, originAreaLabel, ...offer }) => ({
          ...offer,
          kind: "RIDE_OFFERED" as const,
          scheduledAt: departureAt,
          pickupAreaLabel: originAreaLabel,
        })),
      ];
    }
  }
}

export function useCommunityNowSources(group: PlayShareGroup, isMember: boolean) {
  const accountId = useIdentityScope();
  const { transport } = useHoomaFrontend();
  const { kind, targetId } = group;
  const scope = useMemo<Scope | null>(
    () => (accountId && isMember ? { accountId, group: { kind, targetId }, transport } : null),
    [accountId, isMember, kind, targetId, transport],
  );
  const enabled = SOURCES;
  const [clock, setClock] = useState(Date.now);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const activeScope = useRef<Scope | null>(null);
  const pending = useRef(new Map<CommunityNowSource, Read>());
  const rideScheduler = useRef<ReturnType<typeof startRideDiscoveryRefresh> | null>(null);

  const refresh = useCallback(
    async (source: CommunityNowSource) => {
      if (!scope || activeScope.current !== scope || !enabled.some((item) => item === source))
        return false;
      if (pending.current.has(source)) return false;

      const controller = new AbortController();
      let finish!: (succeeded: boolean) => void;
      const done = new Promise<boolean>((resolve) => {
        finish = resolve;
      });
      const read = { scope, controller, done };
      pending.current.set(source, read);
      const isCurrent = () => activeScope.current === scope && pending.current.get(source) === read;
      const update = (getState: (previous: SourceState) => SourceState) => {
        setSnapshot((previous) =>
          previous?.scope === scope && !previous.accessDenied
            ? {
                ...previous,
                sources: { ...previous.sources, [source]: getState(previous.sources[source]) },
              }
            : previous,
        );
      };

      update((previous) => ({ ...previous, status: "loading" }));
      let succeeded = false;
      try {
        const items = await readSource(scope, source, controller.signal);
        if (isCurrent()) {
          update(() => ({ status: "ready", items, stale: false }));
          succeeded = true;
        }
      } catch (reason) {
        if (!isCurrent()) return false;
        if (lostAccess(reason)) {
          activeScope.current = null;
          for (const request of pending.current.values()) request.controller.abort();
          pending.current.clear();
          setSnapshot((previous) =>
            previous?.scope === scope
              ? { scope, sources: initialSources, accessDenied: true }
              : previous,
          );
        } else {
          update((previous) => {
            const items = isTransient(reason) ? previous.items : [];
            return { status: "failed", items, stale: items.length > 0 };
          });
        }
      } finally {
        if (pending.current.get(source) === read) pending.current.delete(source);
        finish(succeeded);
      }
      return succeeded;
    },
    [enabled, scope],
  );

  useEffect(() => {
    activeScope.current = scope;
    setSnapshot(scope ? { scope, sources: initialSources, accessDenied: false } : null);
    queueMicrotask(() => {
      if (scope && activeScope.current === scope)
        for (const source of enabled) void refresh(source);
    });
    const requests = pending.current;
    return () => {
      activeScope.current = null;
      for (const [source, request] of requests) {
        if (request.scope !== scope) continue;
        request.controller.abort();
        requests.delete(source);
      }
    };
  }, [enabled, refresh, scope]);

  const current = snapshot?.scope === scope ? snapshot : null;
  const sources = current?.sources ?? initialSources;
  const accessDenied = current?.accessDenied ?? false;
  const { slides, cutoffs } = useMemo(() => {
    if (!scope || accessDenied) return { slides: [], cutoffs: [] };
    const now = Math.max(clock, Date.now());
    const cutoffs: { source: CommunityNowSource; at: number }[] = [];
    const items = enabled.flatMap((source) =>
      sources[source].items.filter((item) => {
        const at = cutoffInstant(item);
        if (!(at > now)) return false;
        if (Number.isFinite(at)) cutoffs.push({ source, at });
        return true;
      }),
    );
    return {
      slides: buildCommunityNowSlides(
        normalizeCommunityNowCards(items),
        !sources.play.stale && sources.play.status !== "failed",
      ),
      cutoffs,
    };
  }, [scope, accessDenied, enabled, sources, clock]);

  useEffect(() => {
    if (!scope || accessDenied || !cutoffs.length) return;
    const next = Math.min(...cutoffs.map(({ at }) => at));
    const timer = window.setTimeout(
      () => {
        const now = Date.now();
        setClock(now);
        // Hide expired cards even if the API is slow or unavailable. Refill Play/Pitch
        // after their cutoffs; Ride already has its own refresh for these timestamps.
        const due = new Set(cutoffs.filter(({ at }) => at <= now).map(({ source }) => source));
        for (const source of due) if (source !== "ride") void refresh(source);
      },
      Math.min(MAX_TIMEOUT_MS, Math.max(0, next - Date.now())),
    );
    return () => window.clearTimeout(timer);
  }, [scope, accessDenied, cutoffs, refresh]);

  useEffect(() => {
    if (!scope || accessDenied) return;
    function onVisibilityChange() {
      if (document.visibilityState !== "visible") return;
      setClock(Date.now());
      void refresh("play");
      void refresh("pitch");
      void refresh("venues");
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [scope, accessDenied, refresh]);

  useEffect(() => {
    if (!scope || accessDenied) return;
    const scheduler = startRideDiscoveryRefresh(
      async () => {
        await refresh("ride");
      },
      () => {},
    );
    rideScheduler.current = scheduler;
    return () => {
      scheduler.dispose();
      if (rideScheduler.current === scheduler) rideScheduler.current = null;
    };
  }, [scope, accessDenied, refresh]);

  useEffect(() => {
    rideScheduler.current?.updateCutoffs(
      sources.ride.items.flatMap((item) =>
        item.kind === "RIDE_NEEDED" && item.expiresAt
          ? [item.expiresAt]
          : item.kind === "RIDE_OFFERED" && item.scheduledAt
            ? [item.scheduledAt]
            : [],
      ),
    );
  }, [scope, accessDenied, sources.ride.items]);

  async function revalidatePlay() {
    const previous = pending.current.get("play");
    if (previous) await previous.done;
    return pending.current.get("play")?.done ?? refresh("play");
  }

  return { sources, enabled, slides, accessDenied, refresh, revalidatePlay };
}
