import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DiscoveryNowItem } from "@hooma/contracts/discovery";
import type { RideRequestCommunityFeedItem } from "@hooma/contracts/rides";
import type { RideRequestCommunityInteraction } from "@hooma/contracts/ride-community-interaction";
import { HoomaNowFeed, useHoomaTranslation, type HoomaNowFeedItem } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import { createRideApi } from "../rides/api";
import { getRideRequestCommunityInteraction } from "../rides/community-interaction-api";
import { RideRequestResponsePanel } from "../rides/RideRequestResponses";
import { ActiveRideRow } from "../rides/ActiveRideRow";
import { HoomaApiError } from "../http";
import { useIdentityScope } from "../identity-scope";
import { nextRideDiscoveryRefreshDelay } from "../rides/ride-discovery-refresh";
import { useActiveRides } from "../rides/useActiveRides";
import {
  destinationLabel,
  isDriverSelectionRequest,
  rideDirectionLabel,
} from "../rides/ride-view-model";
import { minorUnitsToAmountLabel } from "../rides/ride-money";
import { RideWhistleBoard } from "../whistle/HoomaWhistleBoard";
import { createDiscoveryApi } from "./api";

function messageFrom(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

function isAccessDenied(reason: unknown): boolean {
  return (
    reason instanceof HoomaApiError &&
    ((reason.status === 401 && reason.code === "AUTH_REQUIRED") ||
      (reason.status === 403 && reason.code === "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN"))
  );
}

function filterLiveRideItems(
  items: readonly RideRequestCommunityFeedItem[],
  now = new Date(),
): RideRequestCommunityFeedItem[] {
  const nowMs = now.getTime();
  return items.filter(
    (item) => item.status === "OPEN" && new Date(item.expiresAt).getTime() > nowMs,
  );
}

function compensationLabel(item: RideRequestCommunityFeedItem): string {
  if (item.compensationTerms.type === "FREE") return "FREE";
  return `CASH ${minorUnitsToAmountLabel(
    item.compensationTerms.amountMinor,
    item.compensationTerms.currency,
  )}`;
}

function rideSummary(item: RideRequestCommunityFeedItem): string {
  return [
    `Pickup: ${item.pickupAreaLabel}`,
    `${item.passengerCount} passenger${item.passengerCount === 1 ? "" : "s"}`,
    compensationLabel(item),
  ].join(" · ");
}

function rideTimeRemaining(item: RideRequestCommunityFeedItem, now = new Date()): string {
  const remainingMs = new Date(item.expiresAt).getTime() - now.getTime();
  if (remainingMs <= 0) return "expired";
  const minutes = Math.ceil(remainingMs / 60000);
  if (minutes < 60) return `${minutes} min remaining`;
  const hours = Math.ceil(minutes / 60);
  return `${hours} hr remaining`;
}

function requesterInitials(interaction: RideRequestCommunityInteraction): string {
  const label =
    interaction.requester?.displayName || interaction.requester?.username || "Ride requester";
  return (
    label
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "R"
  );
}

function CommunityRideRequestExpansion({
  communityId,
  item,
  onRideChanged,
  onRideAccepted,
}: {
  readonly communityId: string;
  readonly item: RideRequestCommunityFeedItem;
  /** A response was accepted or declined: the Ride lists outside this card must be re-read. */
  readonly onRideChanged: () => void | Promise<void>;
  /** The owner accepted a driver: the member's own Ride entry is adopted from this confirmation. */
  readonly onRideAccepted: (item: RideRequestCommunityFeedItem) => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const [interaction, setInteraction] = useState<RideRequestCommunityInteraction | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const refresh = useCallback(() => {
    setRefreshToken((value) => value + 1);
    void onRideChanged();
  }, [onRideChanged]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void getRideRequestCommunityInteraction(transport, communityId, item.id)
      .then((response) => {
        if (active) setInteraction(response);
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to open this Ride request"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [communityId, item.id, protectedError, transport]);

  if (loading) return <p className="hooma-now-ride-detail__state">Loading requester…</p>;
  if (error && !interaction)
    return <p className="hooma-now-ride-detail__state is-error">{error}</p>;

  const requester = interaction?.requester ?? null;
  // The server's own fact; older API responses only carry canWhistle, which was its inverse.
  const isRequester = interaction ? (interaction.isRequester ?? !interaction.canWhistle) : false;

  return (
    <div className="hooma-now-ride-detail">
      <div className="hooma-now-ride-detail__requester">
        {requester?.photoUrl ? (
          <img
            src={resolveCanonicalUserPhotoUrl(requester.photoUrl, transport.baseUrl) ?? undefined}
            alt=""
          />
        ) : (
          <span className="hooma-now-ride-detail__avatar" aria-hidden="true">
            {interaction ? requesterInitials(interaction) : "R"}
          </span>
        )}
        <div>
          <small>REQUESTED BY</small>
          {requester ? (
            <>
              <strong>{requester.displayName}</strong>
              <a href={`/profile/${encodeURIComponent(requester.username)}`}>
                @{requester.username}
              </a>
            </>
          ) : (
            <strong>Requester profile unavailable</strong>
          )}
        </div>
      </div>

      <a
        className="ride-link"
        href={`/rides/requests/${encodeURIComponent(item.id)}?community=${encodeURIComponent(communityId)}`}
      >
        {isRequester ? "Manage this Ride request" : "Open Ride request details"}
      </a>

      {isRequester ? (
        <p className="hooma-now-ride-detail__state">This is your Ride request.</p>
      ) : null}

      {/* The canonical Ride panel owns responses, selection and eligibility; it reads only for the
          Request types that take driver responses, and only once this card is expanded. */}
      {interaction && isDriverSelectionRequest(item) ? (
        <RideRequestResponsePanel
          key={`${item.id}:${isRequester}`}
          requestId={item.id}
          owner={isRequester}
          canDecide={Date.parse(item.expiresAt) > Date.now()}
          departureAt={item.desiredDepartureAt}
          rideLabel={rideDirectionLabel(item)}
          openRideHref={`/rides/requests/${encodeURIComponent(item.id)}?community=${encodeURIComponent(communityId)}`}
          refreshToken={refreshToken}
          onChanged={refresh}
          onAccepted={() => onRideAccepted(item)}
        />
      ) : null}

      {interaction ? (
        <RideWhistleBoard rideRequestId={item.id} canCompose={interaction.canWhistle} />
      ) : null}

      {error && interaction ? (
        <p className="hooma-now-ride-detail__state is-error">{error}</p>
      ) : null}
    </div>
  );
}

function rideToHoomaNowItem(
  item: RideRequestCommunityFeedItem,
  communityId: string,
  onRideChanged: () => void | Promise<void>,
  onRideAccepted: (item: RideRequestCommunityFeedItem) => void,
  scope: string | null | undefined,
): HoomaNowFeedItem {
  return {
    id: `ride-request-${item.id}`,
    title: `NEEDS A RIDE · ${destinationLabel(item.destination)}`,
    summary: rideSummary(item),
    sourceLabel: "Ride",
    urgency: "ACTIVE",
    startsAt: item.desiredDepartureAt,
    endsAt: item.expiresAt,
    occurredAt: item.createdAt,
    context: {
      communityName: null,
      city: null,
      houma: null,
    },
    detailRows: [
      rideTimeRemaining(item),
      item.note ? `Note: ${item.note}` : "Public pickup area only",
    ],
    actionLabel: "View ride request",
    expansion: (
      // Private response state belongs to the account that opened it: a different account remounts it.
      <CommunityRideRequestExpansion
        key={`${scope ?? "anonymous"}:${item.id}`}
        communityId={communityId}
        item={item}
        onRideChanged={onRideChanged}
        onRideAccepted={onRideAccepted}
      />
    ),
  };
}

export function HoomaNowSection() {
  const { api, transport } = useHoomaFrontend();
  const { t } = useHoomaTranslation("home");
  // Read through a ref: a language switch re-labels the error without restarting the live feed.
  const loadFailed = useRef(t("now.loadFailed"));
  loadFailed.current = t("now.loadFailed");
  const discoveryApi = useMemo(() => createDiscoveryApi(transport), [transport]);
  const [items, setItems] = useState<DiscoveryNowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [focusCommunityId, setFocusCommunityId] = useState<string | undefined>();
  const [focusReady, setFocusReady] = useState(false);
  const refreshSeconds = useRef(30);

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((me) => {
        if (active) setFocusCommunityId(me?.communities[0]?.id);
      })
      .catch(() => {
        if (active) setFocusCommunityId(undefined);
      })
      .finally(() => {
        if (active) setFocusReady(true);
      });
    return () => {
      active = false;
    };
  }, [api]);

  const load = useCallback(
    async (showLoading = false) => {
      if (showLoading) setLoading(true);
      try {
        const response = await discoveryApi.now(30, focusCommunityId);
        setItems(response.items);
        refreshSeconds.current = response.refreshAfterSeconds;
        setError("");
      } catch (reason) {
        setError(messageFrom(reason, loadFailed.current));
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [discoveryApi, focusCommunityId],
  );

  useEffect(() => {
    if (!focusReady) return;
    let active = true;
    let timer = 0;

    const refresh = async (showLoading = false) => {
      if (!active) return;
      await load(showLoading);
      if (!active) return;
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") void refresh(false);
        else timer = window.setTimeout(() => void refresh(false), refreshSeconds.current * 1000);
      }, refreshSeconds.current * 1000);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") void load(false);
    };

    void refresh(true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [focusReady, load]);

  return (
    <section className="hooma-now" aria-labelledby="hooma-now-title">
      <header className="hooma-now__header">
        <div>
          <p className="hooma-now__eyebrow">{t("now.eyebrow")}</p>
          <h2 id="hooma-now-title" className="hooma-now__title">
            HOOMA NOW
          </h2>
          <p className="hooma-now__intro">
            {focusCommunityId ? t("now.introFocused") : t("now.intro")}
          </p>
        </div>
        <span className="hooma-now__live" aria-label={t("now.liveLabel")}>
          <span aria-hidden="true" /> {t("now.live")}
        </span>
      </header>

      {loading ? <p className="hooma-now__state">{t("now.loading")}</p> : null}
      {!loading && error && items.length === 0 ? (
        <div className="hooma-now__state hooma-now__state--error" role="status">
          <p>{error}</p>
          <button type="button" onClick={() => void load(true)}>
            {t("now.retry")}
          </button>
        </div>
      ) : null}
      {!loading && !error && items.length === 0 ? (
        <p className="hooma-now__state">{t("now.empty")}</p>
      ) : null}
      {items.length > 0 ? <HoomaNowFeed items={items} /> : null}
      {error && items.length > 0 ? (
        <p className="hooma-now__refresh-warning" role="status">
          {t("now.refreshPaused")}
        </p>
      ) : null}
    </section>
  );
}

export function CommunityHoomaNowSection({ communityId }: { readonly communityId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [rideItems, setRideItems] = useState<RideRequestCommunityFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const scope = useIdentityScope();
  const {
    rides: activeRides,
    refresh: refreshActiveRides,
    adopt: adoptActiveRide,
  } = useActiveRides();

  const visibleRideItems = useMemo(() => filterLiveRideItems(rideItems), [rideItems]);

  // Only the newest read may apply: an older response, or one begun for a previous identity, describes
  // a feed that is no longer current and must not overwrite it.
  const loadSequence = useRef(0);
  const load = useCallback(
    async (showLoading = false) => {
      const read = ++loadSequence.current;
      const isCurrent = () => read === loadSequence.current;
      if (showLoading) setLoading(true);
      try {
        const response = await rideApi.listCommunityRequests(communityId, { limit: 30 });
        if (!isCurrent()) return;
        // The public feed is the only authority for what is advertised: whatever the server no longer
        // lists (cancelled, expired, withdrawn, matched, access revoked) leaves the screen.
        setRideItems(filterLiveRideItems(response.items));
        setError("");
      } catch (reason) {
        if (isCurrent()) {
          // A refusal is definitive: nothing the member is no longer allowed to see may stay on screen.
          // A network or server fault is transient and keeps the last known feed.
          if (isAccessDenied(reason)) setRideItems([]);
          setError(protectedError(reason, "Unable to load HOOMA NOW"));
        }
      } finally {
        if (isCurrent()) setLoading(false);
      }
    },
    [communityId, protectedError, rideApi],
  );

  // After an accept or decline the Request may leave the open feed and the member's own Ride entry
  // appears: re-read both. The two reads are independent and the feed stays authoritative; an accepted
  // Ride is carried by the member's own private list (adopted from the accept itself), never by keeping
  // a public advertisement on screen.
  const onRideChanged = useCallback(async () => {
    await Promise.all([refreshActiveRides(), load(false)]);
  }, [load, refreshActiveRides]);

  const onRideAccepted = useCallback(
    (item: RideRequestCommunityFeedItem) =>
      adoptActiveRide({
        requestId: item.id,
        role: "PASSENGER",
        destination: destinationLabel(item.destination),
        departureAt: item.desiredDepartureAt,
        href: `/rides/requests/${encodeURIComponent(item.id)}`,
      }),
    [adoptActiveRide],
  );

  const feedItems = useMemo(
    () =>
      visibleRideItems.map((item) =>
        rideToHoomaNowItem(item, communityId, onRideChanged, onRideAccepted, scope),
      ),
    [communityId, onRideAccepted, onRideChanged, scope, visibleRideItems],
  );

  useEffect(() => {
    // The feed a member may see depends on their Community access: a different identity starts clean,
    // and any read still in flight for the previous identity is discarded.
    loadSequence.current++;
    setRideItems([]);
    let active = true;
    let timer = 0;
    const refresh = async (showLoading = false) => {
      if (!active) return;
      await load(showLoading);
      if (!active) return;
      timer = window.setTimeout(() => void refresh(false), 30000);
    };
    void refresh(true);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void load(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load, scope]);

  useEffect(() => {
    // The canonical Ride timer helper caps the delay below the 32-bit limit a browser would run at once.
    const delay = nextRideDiscoveryRefreshDelay(visibleRideItems.map((item) => item.expiresAt));
    if (!delay) return;
    const timer = window.setTimeout(() => {
      setRideItems((current) => filterLiveRideItems(current));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [visibleRideItems]);

  return (
    <section className="hooma-now hooma-now--community" aria-labelledby="community-hooma-now-title">
      <header className="hooma-now__header">
        <div>
          <p className="hooma-now__eyebrow">MEMBERS LIVE FEED</p>
          <h2 id="community-hooma-now-title" className="hooma-now__title">
            HOOMA NOW
          </h2>
          <p className="hooma-now__intro">
            Active Ride requests shared with this HOOMA appear here while open and unexpired.
          </p>
        </div>
        <span className="hooma-now__live" aria-label="Live community activity feed">
          <span aria-hidden="true" /> LIVE
        </span>
      </header>

      {activeRides.length > 0 ? (
        <div className="ride-active-list" aria-label="Your Ride">
          {activeRides.map((ride) => (
            <ActiveRideRow ride={ride} key={`${ride.role}:${ride.requestId}`} />
          ))}
        </div>
      ) : null}

      {loading ? <p className="hooma-now__state">Finding live HOOMA activity…</p> : null}
      {!loading && error && feedItems.length === 0 ? (
        <div className="hooma-now__state hooma-now__state--error" role="status">
          <p>{error}</p>
          <button type="button" onClick={() => void load(true)}>
            Try again
          </button>
        </div>
      ) : null}
      {!loading && !error && feedItems.length === 0 ? (
        <p className="hooma-now__state">No live Ride requests in HOOMA NOW right now.</p>
      ) : null}
      {feedItems.length > 0 ? <HoomaNowFeed items={feedItems} /> : null}
      {error && feedItems.length > 0 ? (
        <p className="hooma-now__refresh-warning" role="status">
          Live refresh paused. Showing the latest activity we have.
        </p>
      ) : null}
    </section>
  );
}
