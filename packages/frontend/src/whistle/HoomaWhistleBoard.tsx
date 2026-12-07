import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useHoomaFrontend } from "../context";
import { HoomaApiError, type WhistleList } from "../api";
import { listEventWhistles, sendEventWhistle } from "./event-api";
import { emptyWhistleList, mergeNewestWhistlePage, mergeOlderWhistlePage } from "./history";
import { WhistleAction } from "./WhistleAction";
import { WhistleRoom } from "./WhistleRoom";

const MAX_GRAPHEMES = 33;
const WHISTLE_ACTIVE_REFRESH_INTERVAL_MS = 10_000;
const WHISTLE_QUIET_REFRESH_INTERVAL_MS = 30_000;
const WHISTLE_HIDDEN_REFRESH_INTERVAL_MS = 60_000;

type BoardContext =
  "COMMUNITY" | "EVENT" | "ATHLETES" | "RIDE" | "RIDE_PARTICIPATION" | "RIDE_REQUEST_RESPONSE";

/** Private Ride contexts: a refusal means the viewer has no access (now), so the board stays hidden. */
const isPrivateRideContext = (contextType: BoardContext) =>
  contextType === "RIDE_PARTICIPATION" || contextType === "RIDE_REQUEST_RESPONSE";

type WhistleBoardProps = {
  readonly contextType: BoardContext;
  readonly contextId: string;
  readonly eyebrow: string;
  readonly emptyTitle: string;
  readonly emptyText: string;
  readonly canCompose?: boolean;
};

function graphemeCount(value: string): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(value)).length;
}

function resetLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "00:00 UTC"
    : new Intl.DateTimeFormat(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
        timeZoneName: "short",
      }).format(date);
}

function WhistleBoard({
  contextType,
  contextId,
  eyebrow,
  emptyTitle,
  emptyText,
  canCompose = true,
}: WhistleBoardProps) {
  const { api, transport, protectedError } = useHoomaFrontend();
  const [feed, setFeed] = useState<WhistleList>(() => emptyWhistleList());
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [authorized, setAuthorized] = useState(contextType !== "EVENT");
  const [error, setError] = useState("");
  const count = graphemeCount(body);
  const feedItemsLengthRef = useRef(0);

  useEffect(() => {
    feedItemsLengthRef.current = feed.items.length;
  }, [feed.items.length]);

  function nextRefreshInterval(): number {
    if (document.visibilityState === "hidden") return WHISTLE_HIDDEN_REFRESH_INTERVAL_MS;
    return feedItemsLengthRef.current
      ? WHISTLE_ACTIVE_REFRESH_INTERVAL_MS
      : WHISTLE_QUIET_REFRESH_INTERVAL_MS;
  }

  const fetchPage = useCallback(
    (cursor?: string) =>
      contextType === "COMMUNITY"
        ? api.whistles.community(contextId, cursor)
        : contextType === "ATHLETES"
          ? api.whistles.athletes(contextId, cursor)
          : contextType === "RIDE"
            ? cursor
              ? api.whistles.ride(contextId, cursor)
              : api.whistles.ride(contextId)
            : contextType === "RIDE_PARTICIPATION"
              ? api.whistles.rideParticipation(contextId, cursor)
              : contextType === "RIDE_REQUEST_RESPONSE"
                ? api.whistles.rideRequestResponse(contextId, cursor)
                : listEventWhistles(transport, contextId, cursor),
    [api, contextId, contextType, transport],
  );

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const next = await fetchPage();
        setFeed((current) => mergeNewestWhistlePage(current, next));
        setAuthorized(true);
        setError("");
      } catch (reason) {
        if (
          (contextType === "EVENT" ||
            contextType === "ATHLETES" ||
            contextType === "RIDE" ||
            isPrivateRideContext(contextType)) &&
          reason instanceof HoomaApiError &&
          (reason.status === 401 || reason.status === 403)
        ) {
          setAuthorized(false);
          setError("");
        } else {
          setError(protectedError(reason, "Could not load Whistles"));
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [contextType, fetchPage, protectedError],
  );

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      if (stopped) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void load(true).finally(schedule);
      }, nextRefreshInterval());
    };
    const onVisibilityChange = () => schedule();

    void load();
    schedule();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (timer) clearTimeout(timer);
    };
  }, [load]);

  async function loadOlder() {
    const cursor = feed.nextCursor;
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const older = await fetchPage(cursor);
      setFeed((current) => mergeOlderWhistlePage(current, older));
      setError("");
    } catch (reason) {
      setError(protectedError(reason, "Could not load older Whistles"));
    } finally {
      setLoadingOlder(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCompose || !body.trim() || count > MAX_GRAPHEMES || sending || feed.remainingToday <= 0)
      return;
    setSending(true);
    setError("");
    try {
      if (contextType === "COMMUNITY") {
        await api.whistles.sendToCommunity(contextId, body);
      } else if (contextType === "ATHLETES") {
        await api.whistles.sendToAthletes(contextId, body);
      } else if (contextType === "RIDE") {
        await api.whistles.sendToRide(contextId, body);
      } else if (contextType === "RIDE_PARTICIPATION") {
        await api.whistles.sendToRideParticipation(contextId, body);
      } else if (contextType === "RIDE_REQUEST_RESPONSE") {
        await api.whistles.sendToRideRequestResponse(contextId, body);
      } else {
        await sendEventWhistle(transport, contextId, body);
      }
      setBody("");
      await load(true);
    } catch (reason) {
      setError(protectedError(reason, "Could not send Whistle"));
    } finally {
      setSending(false);
    }
  }

  if (
    (contextType === "EVENT" ||
      contextType === "ATHLETES" ||
      contextType === "RIDE" ||
      isPrivateRideContext(contextType)) &&
    !loading &&
    !authorized
  )
    return null;

  return (
    <article
      className={`panel hooma-hq-module whistle-module hooma-whistle-board hooma-whistle-board--${contextType.toLowerCase()}`}
    >
      <div className="whistle-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>Whistle Board</h2>
        </div>
        <span className="whistle-quota">
          <strong>{feed.remainingToday}</strong>/11 left today
        </span>
      </div>
      <p className="whistle-rule">
        33 graphemes per Whistle. Every member starts fresh with 11 at 00:00 UTC. Today&apos;s
        Whistles disappear at the same reset.
      </p>
      {feed.resetsAt ? (
        <small className="muted">Next reset: {resetLabel(feed.resetsAt)}</small>
      ) : null}

      {canCompose ? (
        <form className="whistle-composer" onSubmit={submit}>
          <label>
            <span>Send a signal</span>
            <div className="whistle-input-row">
              <input
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Pitch at 7? ⚽"
                aria-describedby={`whistle-count-${contextType}-${contextId}`}
              />
              <WhistleAction
                type="submit"
                label={sending ? "Sending…" : "Whistle"}
                trailing={`${feed.remainingToday}/11`}
                disabled={
                  !body.trim() || count > MAX_GRAPHEMES || sending || feed.remainingToday <= 0
                }
              />
            </div>
          </label>
          <small
            id={`whistle-count-${contextType}-${contextId}`}
            className={count > MAX_GRAPHEMES ? "is-over" : ""}
          >
            {count}/{MAX_GRAPHEMES} graphemes
          </small>
        </form>
      ) : null}

      {error ? <div className="error-box">{error}</div> : null}
      <WhistleRoom
        items={feed.items}
        loading={loading}
        emptyText={`${emptyTitle} ${emptyText}`}
        hasOlder={Boolean(feed.nextCursor)}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void loadOlder()}
      />
    </article>
  );
}

export function HoomaWhistleBoard({ communityId }: { readonly communityId: string }) {
  return (
    <WhistleBoard
      contextType="COMMUNITY"
      contextId={communityId}
      eyebrow="PRIVATE · MEMBERS ONLY"
      emptyTitle="Quiet in the HOOMA."
      emptyText="Be the first to send a short signal today."
    />
  );
}

export function EventWhistleBoard({ eventId }: { readonly eventId: string }) {
  return (
    <WhistleBoard
      contextType="EVENT"
      contextId={eventId}
      eyebrow="EVENT · PARTICIPANTS"
      emptyTitle="Quiet before kickoff."
      emptyText="Be the first participant to send a short matchday signal."
    />
  );
}

export function AthletesWhistleBoard({
  athletesCommunityId,
}: {
  readonly athletesCommunityId: string;
}) {
  return (
    <WhistleBoard
      contextType="ATHLETES"
      contextId={athletesCommunityId}
      eyebrow="ATHLETES · MEMBERS ONLY"
      emptyTitle="Quiet in this Athletes community."
      emptyText="Be the first active member to send a short signal today."
    />
  );
}

export function RideWhistleBoard({
  rideRequestId,
  canCompose = true,
}: {
  readonly rideRequestId: string;
  readonly canCompose?: boolean;
}) {
  return (
    <WhistleBoard
      contextType="RIDE"
      contextId={rideRequestId}
      eyebrow="RIDE · REQUEST"
      emptyTitle="Quiet on this Ride request."
      emptyText="Whistles here stay attached to this exact Ride request."
      canCompose={canCompose}
    />
  );
}

/** The private Whistle of one accepted Offer participation: its driver and accepted passenger only. */
export function RideParticipationWhistleBoard({
  participationId,
}: {
  readonly participationId: string;
}) {
  return (
    <WhistleBoard
      contextType="RIDE_PARTICIPATION"
      contextId={participationId}
      eyebrow="RIDE · PRIVATE"
      emptyTitle="No messages yet."
      emptyText="Only the driver and this accepted passenger can read this."
    />
  );
}

/** The private Whistle of one live Request selection: the Request owner and the selected driver only. */
export function RideRequestResponseWhistleBoard({ responseId }: { readonly responseId: string }) {
  return (
    <WhistleBoard
      contextType="RIDE_REQUEST_RESPONSE"
      contextId={responseId}
      eyebrow="RIDE · PRIVATE"
      emptyTitle="No messages yet."
      emptyText="Only the passenger and the selected driver can read this."
    />
  );
}
