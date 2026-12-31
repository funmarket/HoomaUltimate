import { venueGeographyLabel } from "../maps/venue-geography-label";
import { PlayCatalogPending } from "./PlayCatalogPending";
import { playText } from "./play-copy";
import { setInterfaceProduct, useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { HoomaApiError, isSignedOut } from "../http";
import { EventWhistleBoard } from "../whistle/HoomaWhistleBoard";
import type {
  EventParticipationActions,
  EventRsvpState,
  FormationRosterPlayer,
  PublicEvent,
} from "./api";
import { EventVenueDirections } from "./EventVenueDirections";
import { PlayEventDetail, type ActiveRsvpState } from "./PlayEventDetail";
import type { CreatorSheetComponent } from "./PlayOrganizerStrip";
import type { PlayerCardComponent } from "./PlayRoster";
import { useEventApi } from "./useEventApi";
import { createPlayApi } from "./play-api";

type IconProps = { readonly color?: string };

function activeRsvp(status: EventRsvpState | undefined): ActiveRsvpState {
  return status === "CONFIRMED" || status === "WAITLISTED" || status === "ATTENDED" ? status : null;
}

function CalendarIcon({ color }: IconProps = {}) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={color ? { color } : undefined}
    >
      <rect x="4" y="5.5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M7.5 3.5v4M16.5 3.5v4M4 9h16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
function PinIcon({ color }: IconProps = {}) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={color ? { color } : undefined}
    >
      <path
        d="M12 21s6.3-5.3 6.3-11A6.3 6.3 0 1 0 5.7 10C5.7 15.7 12 21 12 21Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="12" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
function UsersIcon({ color }: IconProps = {}) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={color ? { color } : undefined}
    >
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.65" />
      <circle cx="16.5" cy="9" r="2.2" stroke="currentColor" strokeWidth="1.45" />
      <path
        d="M3.8 19c.45-4 2.2-6 5.2-6s4.75 2 5.2 6M14.1 14.2c2.65.1 4.3 1.7 4.8 4.8"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EventDetailPage({
  eventId,
  CreatorCard,
  CreatorWhistle,
  PlayerCard,
  whistleViewer,
}: {
  readonly eventId: string;
  readonly PlayerCard?: PlayerCardComponent;
  readonly CreatorCard?: CreatorSheetComponent;
  /** The viewer's own Whistle conversation with the organizer. */
  readonly CreatorWhistle?: CreatorSheetComponent;
  readonly whistleViewer?: string | undefined;
}) {
  const { t, ready } = useHoomaTranslation("play");
  const {
    t: watchText,
    language: watchLanguage,
    ready: watchReady,
    unavailable: watchUnavailable,
  } = useHoomaTranslation("watch");
  const { t: commonText } = useHoomaTranslation("common");
  const [watchStatus, setWatchStatus] = useState<
    "addedWaitlist" | "youAreGoing" | "rsvpCancelled" | null
  >(null);
  const eventApi = useEventApi();
  const { transport, protectedError } = useHoomaFrontend();
  const playApi = useMemo(() => createPlayApi(transport), [transport]);
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [rsvp, setRsvp] = useState<ActiveRsvpState>(null);
  const [actions, setActions] = useState<EventParticipationActions | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [guest, setGuest] = useState(false);
  const [participationLoading, setParticipationLoading] = useState(true);
  const [actionPending, setActionPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const participationRequest = useRef(0);
  const activePlay = event?.id === eventId && event.type === "PLAY";
  const activeWatch = event?.id === eventId && event.type === "WATCH";
  const [lineupPlayers, setLineupPlayers] = useState<FormationRosterPlayer[]>([]);
  useEffect(() => {
    if (!activePlay) {
      setLineupPlayers([]);
      return;
    }
    let active = true;
    eventApi.lineup(eventId).then(
      (lineup) => {
        if (active) setLineupPlayers(lineup.players);
      },
      () => {
        if (active) setLineupPlayers([]);
      },
    );
    return () => {
      active = false;
    };
  }, [activePlay, eventApi, eventId]);
  useEffect(() => {
    if (activePlay || activeWatch) {
      void setInterfaceProduct(activeWatch ? "watch" : "play").catch(() => undefined);
    }
  }, [activePlay, activeWatch, eventId]);

  useEffect(() => {
    setWatchStatus(null);
    // A previous event's management authority must never carry over to this one.
    setCanManage(false);
    setActions(null);
    void reloadEvent();
    void reloadParticipation();
  }, [eventApi, eventId, playApi, protectedError]);

  async function reloadEvent() {
    try {
      setEvent(await eventApi.publicDetail(eventId));
      return;
    } catch (reason) {
      if (!(reason instanceof HoomaApiError) || reason.status !== 404) {
        setError(reason instanceof Error ? reason.message : "Unable to load event");
        return;
      }
    }

    try {
      setEvent(await playApi.matchDetail(eventId));
    } catch (reason) {
      if (reason instanceof HoomaApiError && reason.status === 401) {
        setError(protectedError(reason, "Sign in to view this Play match"));
        return;
      }
      setError(reason instanceof Error ? reason.message : "Unable to load event");
    }
  }

  async function reloadParticipation() {
    setParticipationLoading(true);
    const request = ++participationRequest.current;
    try {
      const result = await eventApi.myRsvp(eventId);
      if (request !== participationRequest.current) return;
      setGuest(false);
      setRsvp(activeRsvp(result.rsvp?.status));
      setActions(result.actions);
      setCanManage(result.actions.canManage);
    } catch (reason) {
      if (request !== participationRequest.current) return;
      // Fail closed: manage authority exists only after a successful server read.
      setCanManage(false);
      if (reason instanceof HoomaApiError && reason.status === 401) {
        setGuest(isSignedOut(reason));
        setRsvp(null);
        setActions(null);
      } else setError(reason instanceof Error ? reason.message : "Unable to load RSVP state");
    } finally {
      if (request === participationRequest.current) setParticipationLoading(false);
    }
  }

  async function join() {
    setActionPending(true);
    setError("");
    setStatus("");
    setWatchStatus(null);
    try {
      const result = await eventApi.join(eventId);
      const key = result.status === "WAITLISTED" ? "addedWaitlist" : "youAreGoing";
      if (activeWatch) setWatchStatus(key);
      else setStatus(playText(key));
      await Promise.all([reloadEvent(), reloadParticipation()]);
    } catch (reason) {
      setError(
        protectedError(reason, activeWatch ? watchText("joinError") : playText("joinError")),
      );
    } finally {
      setActionPending(false);
    }
  }

  async function reconfirm() {
    setActionPending(true);
    setError("");
    setStatus("");
    setWatchStatus(null);
    try {
      await eventApi.reconfirm(eventId);
      setStatus(activePlay ? playText("thanksReconfirm") : "Thanks, you are still coming.");
      await reloadParticipation();
    } catch (reason) {
      setError(
        protectedError(reason, activePlay ? playText("reconfirmError") : "Unable to reconfirm"),
      );
    } finally {
      setActionPending(false);
    }
  }

  async function leave() {
    setActionPending(true);
    setError("");
    setStatus("");
    setWatchStatus(null);
    try {
      await eventApi.cancelRsvp(eventId);
      if (activeWatch) setWatchStatus("rsvpCancelled");
      else setStatus(playText("rsvpCancelled"));
      await Promise.all([reloadEvent(), reloadParticipation()]);
    } catch (reason) {
      setError(
        protectedError(reason, activeWatch ? watchText("leaveError") : playText("leaveGameError")),
      );
    } finally {
      setActionPending(false);
    }
  }

  if (!event || event.id !== eventId)
    return error ? (
      <div className="hooma-lane--content">
        <p className="error">{error}</p>
      </div>
    ) : (
      <div className="hooma-lane--content">
        <p className="status">Loading event…</p>
      </div>
    );

  const isWatch = event.type === "WATCH";
  if (!isWatch && !ready) return <PlayCatalogPending />;
  if (isWatch && !watchReady) {
    return (
      <div className="hooma-lane--content">
        <p className="status" role="status">
          {commonText(watchUnavailable ? "language.screenUnavailable" : "language.screenLoading")}
        </p>
        {watchUnavailable ? (
          <button type="button" onClick={() => window.location.reload()}>
            {commonText("language.reloadScreen")}
          </button>
        ) : null}
      </div>
    );
  }
  const location = isWatch
    ? event.place?.name || watchText("venuePending")
    : [
        event.place?.name || event.venueName || event.address || t("venuePending"),
        venueGeographyLabel(
          event.playDetails?.venueCity,
          event.playDetails?.venueCountryCode,
          watchLanguage,
        ),
      ]
        .filter(Boolean)
        .join(" · ");
  // A visitor sees Join like anyone else; pressing it asks for an account and comes back here.
  const canJoin =
    actions?.canJoin ??
    (guest && event.status === "PUBLISHED" && Date.parse(event.startsAt) > Date.now());
  const rsvpLabel =
    rsvp === "WAITLISTED"
      ? watchText("waitlisted")
      : rsvp === "CONFIRMED"
        ? watchText("confirmed")
        : rsvp === "ATTENDED"
          ? watchText("checkedIn")
          : null;
  const startsAt = new Date(event.startsAt);
  const watchDate = startsAt.toLocaleDateString(watchLanguage, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const watchTime = startsAt.toLocaleTimeString(watchLanguage, {
    hour: "numeric",
    minute: "2-digit",
  });
  const watchArea = [event.place?.houma, event.place?.city]
    .filter((value): value is string => Boolean(value))
    .join(" · ");
  const watchAuthority =
    event.publisherAuthority === "VERIFIED_PLACE_OWNER"
      ? watchText("venuePublisher")
      : watchText("communityPublisher");

  if (!isWatch)
    return (
      <PlayEventDetail
        event={event}
        location={location}
        rsvp={rsvp}
        actions={actions}
        canManage={canManage}
        canJoin={canJoin}
        pending={actionPending}
        participationLoading={participationLoading}
        status={status}
        error={error}
        players={lineupPlayers}
        whistleViewer={whistleViewer}
        CreatorCard={CreatorCard}
        CreatorWhistle={CreatorWhistle}
        PlayerCard={PlayerCard}
        onJoin={() => void join()}
        onLeave={() => void leave()}
        onReconfirm={() => void reconfirm()}
      />
    );

  return (
    <div className="hooma-lane--content">
      <div className="watch-event-page">
        <section className="watch-event-detail">
          <div className="watch-event-detail__kicker">
            <span>{watchText("eventHeading")}</span>
          </div>

          <div className="watch-event-detail__title-row">
            <div className="watch-event-detail__title-copy">
              <h1>{event.title}</h1>
              {event.description ? (
                <p className="watch-event-detail__subtitle">{event.description}</p>
              ) : null}
            </div>
          </div>

          <div className="watch-event-detail__meta" aria-label={watchText("eventEssentials")}>
            <div className="watch-event-detail__meta-item watch-event-detail__meta-item--date">
              <CalendarIcon />
              <span>
                <strong>{watchDate}</strong>
                <small>{watchTime}</small>
              </span>
            </div>
            <div className="watch-event-detail__meta-item watch-event-detail__meta-item--place">
              <PinIcon />
              <span>
                <strong>{location}</strong>
              </span>
            </div>
            <div className="watch-event-detail__meta-item watch-event-detail__meta-item--going">
              <UsersIcon />
              <span>
                <strong>
                  <bdi dir="ltr">
                    {event._count.rsvps}
                    {event.capacity ? ` / ${event.capacity}` : ""}
                  </bdi>{" "}
                  {watchText("going")}
                </strong>
              </span>
            </div>
          </div>

          <div className="watch-event-detail__venue">
            {event.place?.imageUrl ? (
              <img
                className="watch-event-detail__venue-image"
                src={event.place.imageUrl}
                alt={event.place.name}
              />
            ) : (
              <span className="watch-event-detail__venue-placeholder" aria-hidden="true">
                <PinIcon />
              </span>
            )}
            <div className="watch-event-detail__venue-copy">
              <span className="watch-event-detail__venue-label">{watchText("venue")}</span>
              <strong>{event.place?.name || location}</strong>
              {watchArea ? <small>{watchArea}</small> : null}
            </div>
            <span className="watch-event-detail__authority">{watchAuthority}</span>
          </div>

          <div className="watch-event-detail__actions" aria-label={watchText("eventActions")}>
            {canJoin ? (
              <button
                className="watch-event-detail__action watch-event-detail__action--primary"
                type="button"
                disabled={actionPending || participationLoading}
                onClick={() => void join()}
              >
                <UsersIcon />
                {actionPending ? watchText("joining") : watchText("join")}
              </button>
            ) : null}
            {event.place ? (
              <Link
                className="watch-event-detail__action watch-event-detail__action--place"
                to={`/places/${event.place.id}?eventId=${encodeURIComponent(event.id)}`}
              >
                <PinIcon />
                {watchText("viewPlace")}
              </Link>
            ) : null}
            {canManage ? (
              <a
                className="watch-event-detail__action watch-event-detail__action--edit"
                href={`/events/${event.id}/edit`}
              >
                {watchText("editEvent")}
              </a>
            ) : null}
          </div>

          {rsvpLabel ? (
            <div className="watch-event-detail__participation">
              <span className="watch-event-detail__rsvp-state">{rsvpLabel}</span>
              {actions?.canCancelRsvp ? (
                <button
                  className="watch-event-detail__cancel"
                  type="button"
                  disabled={actionPending}
                  onClick={() => void leave()}
                >
                  {actionPending
                    ? watchText("updating")
                    : rsvp === "WAITLISTED"
                      ? watchText("leaveWaitlist")
                      : watchText("cancelRsvp")}
                </button>
              ) : null}
            </div>
          ) : null}

          {watchStatus ? <p className="success">{watchText(watchStatus)}</p> : null}
          {error ? <p className="error">{error}</p> : null}
        </section>

        {(event.place || event.venuePin) && event.status === "PUBLISHED" ? (
          <EventVenueDirections
            key={`${eventId}:${event.place?.id ?? "manual"}`}
            eventId={eventId}
          />
        ) : null}

        <EventWhistleBoard eventId={eventId} />
      </div>
    </div>
  );
}
