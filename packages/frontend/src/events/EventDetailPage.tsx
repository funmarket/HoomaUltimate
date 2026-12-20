import { currencyMinorUnitExponent } from "@hooma/contracts/money";
import type { PlayMatchCreator, PlayMatchDetail } from "@hooma/contracts/events";
import type { ComponentType } from "react";
import { PlayCatalogPending } from "./PlayCatalogPending";
import { playText } from "./play-copy";
import { setInterfaceProduct, useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { EventWhistleBoard } from "../whistle/HoomaWhistleBoard";
import type { EventParticipationActions, EventRsvpState, PublicEvent } from "./api";
import { EventVenueDirections } from "./EventVenueDirections";
import { EventAttendancePanel } from "./EventAttendancePanel";
import { EventPreviousPlayersPanel } from "./EventPreviousPlayersPanel";
import { canReplayPlayMatch, playAgainHref } from "./play-event-prefill";
import { UserAvatar } from "@hooma/ui/media";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import { EventShareControl } from "./EventShareControl";
import { useEventApi } from "./useEventApi";
import { refereeFixtureHref } from "../officiating/referee-center-path";
import { createPlayApi } from "./play-api";

type ActiveRsvpState = "CONFIRMED" | "WAITLISTED" | "ATTENDED" | null;
type IconProps = { readonly color?: string };

function activeRsvp(status: EventRsvpState | undefined): ActiveRsvpState {
  return status === "CONFIRMED" || status === "WAITLISTED" || status === "ATTENDED" ? status : null;
}

function pretty(value: string | null | undefined): string {
  return value
    ? value
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase())
    : "—";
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
const playYellow = "#f2c94c";

export function EventDetailPage({
  eventId,
  MatchUserCard,
  whistleViewer,
}: {
  readonly eventId: string;
  readonly MatchUserCard?: ComponentType<{
    person: PlayMatchCreator;
    openWhistle: boolean;
    onClose: () => void;
  }>;
  readonly whistleViewer?: string | undefined;
}) {
  const { t, language, ready } = useHoomaTranslation("play");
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
  const [event, setEvent] = useState<
    | (PublicEvent &
        Partial<
          Pick<PlayMatchDetail, "availablePlayers" | "hasVenuePin" | "viewerHasRefereeAssignment">
        >)
    | null
  >(null);
  const [openUser, setOpenUser] = useState<{
    eventId: string;
    username: string;
    openWhistle: boolean;
  } | null>(null);
  const creator = event?.id === eventId && event.type === "PLAY" ? event.creator : null;
  const availablePlayers =
    event?.id === eventId && event.type === "PLAY" && event.status !== "CANCELLED"
      ? event.availablePlayers
      : undefined;
  const rosterPerson =
    openUser?.eventId === eventId
      ? availablePlayers?.find(({ username }) => username === openUser.username)
      : undefined;
  const cardPerson =
    openUser?.eventId === eventId && creator?.username === openUser.username
      ? creator
      : rosterPerson && { ...rosterPerson, photoUrl: null };
  const [rsvp, setRsvp] = useState<ActiveRsvpState>(null);
  const [actions, setActions] = useState<EventParticipationActions | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [participationLoading, setParticipationLoading] = useState(true);
  const [actionPending, setActionPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const participationRequest = useRef(0);
  const eventRequest = useRef(0);
  const activePlay = event?.id === eventId && event.type === "PLAY";
  const activeWatch = event?.id === eventId && event.type === "WATCH";
  useEffect(() => {
    if (activePlay || activeWatch) {
      void setInterfaceProduct(activeWatch ? "watch" : "play").catch(() => undefined);
    }
  }, [activePlay, activeWatch, eventId]);

  useEffect(() => {
    setOpenUser(null);
    setWatchStatus(null);
    // A previous event's management authority must never carry over to this one.
    setCanManage(false);
    setActions(null);
    void reloadEvent();
    void reloadParticipation();
  }, [eventApi, eventId, playApi, protectedError]);

  async function reloadEvent() {
    const request = ++eventRequest.current;
    try {
      const next = await eventApi.publicDetail(eventId);
      if (request === eventRequest.current) setEvent(next);
      return;
    } catch (reason) {
      if (request !== eventRequest.current) return;
      if (!(reason instanceof HoomaApiError) || reason.status !== 404) {
        setError(reason instanceof Error ? reason.message : "Unable to load event");
        return;
      }
    }

    try {
      const next = await playApi.matchDetail(eventId);
      if (request === eventRequest.current) setEvent(next);
    } catch (reason) {
      if (request !== eventRequest.current) return;
      if (reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status)) {
        setEvent(null);
        setOpenUser(null);
      }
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
      setRsvp(activeRsvp(result.rsvp?.status));
      setActions(result.actions);
      setCanManage(result.actions.canManage);
    } catch (reason) {
      if (request !== participationRequest.current) return;
      // Fail closed: manage authority exists only after a successful server read.
      setCanManage(false);
      if (reason instanceof HoomaApiError && reason.status === 401) {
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
    : event.place?.name || event.venueName || event.address || t("venuePending");
  const play = event.playDetails;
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

  return (
    <div className="hooma-lane--content">
      <div className="play-event-page">
        {isWatch ? (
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
              {actions?.canJoin ? (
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
        ) : (
          <section className="play-event-card play-event-card--matchday">
            <header className="play-event-matchday">
              <div className="play-event-card__kicker-row">
                <div className="play-event-card__kicker">{t("pickupMatch")}</div>
                <span className="play-event-card__ticket-mark">{t("matchday")}</span>
              </div>
              <div
                className={
                  creator
                    ? "play-event-matchday__body play-event-matchday__body--organizer"
                    : "play-event-matchday__body"
                }
              >
                <div>
                  <div className="play-event-card__title-row">
                    <span className="play-event-card__ball">
                      <img
                        src="/brand/hooma-play-more.png"
                        width="510"
                        height="512"
                        alt="HOOMA Play More"
                      />
                    </span>
                    <div>
                      <h1>{event.title}</h1>
                      {event.description ? <p>{event.description}</p> : null}
                    </div>
                  </div>
                  <div className="play-event-card__meta" aria-label={t("matchEssentials")}>
                    <span>
                      <CalendarIcon />
                      {new Date(event.startsAt).toLocaleString(language)}
                    </span>
                    <span>
                      <PinIcon />
                      {location}
                    </span>
                    <span>
                      <UsersIcon />
                      {event._count.rsvps}
                      {event.capacity ? ` / ${event.capacity}` : ""} {t("going")}
                    </span>
                  </div>
                </div>
                {creator ? (
                  <aside className="play-event-card__creator" aria-label={t("matchOrganizer")}>
                    <span className="play-event-card__organizer-badge">{t("matchOrganizer")}</span>
                    <div className="play-event-card__organizer-photo">
                      <UserAvatar
                        src={resolveCanonicalUserPhotoUrl(creator.photoUrl, transport.baseUrl)}
                        displayName={creator.displayName}
                      />
                    </div>
                    <strong>
                      <bdi>{creator.displayName}</bdi>
                    </strong>
                    {MatchUserCard ? (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={t("openUserCard", { name: creator.displayName })}
                        onClick={(click) => {
                          click.currentTarget.focus();
                          setOpenUser({
                            eventId,
                            username: creator.username,
                            openWhistle: false,
                          });
                        }}
                      >
                        <bdi>@{creator.username}</bdi>
                      </button>
                    ) : (
                      <bdi>@{creator.username}</bdi>
                    )}
                    {creator.playGamesOrganized != null ? (
                      <small>
                        {commonText("playGamesOrganized")}:{" "}
                        <bdi>
                          {new Intl.NumberFormat(language).format(creator.playGamesOrganized)}
                        </bdi>
                      </small>
                    ) : null}
                    {MatchUserCard && whistleViewer && whistleViewer !== creator.username ? (
                      <button
                        type="button"
                        className="play-event-card__organizer-whistle"
                        aria-haspopup="dialog"
                        onClick={(click) => {
                          click.currentTarget.focus();
                          setOpenUser({
                            eventId,
                            username: creator.username,
                            openWhistle: true,
                          });
                        }}
                      >
                        {t("matchOrganizerWhistle")}
                      </button>
                    ) : null}
                  </aside>
                ) : null}
              </div>
            </header>
            {event.place ? (
              <div className="play-event-card__tagged-pitch">
                <span
                  className="play-event-card__tagged-pitch-icon"
                  aria-hidden="true"
                  style={{
                    width: "auto",
                    height: "auto",
                    borderRadius: 0,
                    background: "transparent",
                    color: playYellow,
                  }}
                >
                  <PinIcon color={playYellow} />
                </span>
                <div>
                  <small>HOOMA Pitch</small>
                  <strong>{event.place.name}</strong>
                  <span>{[event.place.city, event.place.houma].filter(Boolean).join(" · ")}</span>
                </div>
                <a href={`/pitch/${event.place.id}`}>{t("viewPitch")}</a>
              </div>
            ) : null}

            {event.status === "CANCELLED" ? (
              <p className="play-reconfirm play-event-card__cancelled" role="status">
                {t("cancelledGame")}
              </p>
            ) : null}

            <div className="play-event-card__facts" aria-label={t("matchFacts")}>
              <div>
                <span>{t("format")}</span>
                <strong>{pretty(play?.format)}</strong>
              </div>
              {play?.pitchSurface ? (
                <div>
                  <span>{t("pitchSurface")}</span>
                  <strong>{t(`pitchSurface_${play.pitchSurface}`)}</strong>
                </div>
              ) : (
                <div>
                  <span>{t("pitchType")}</span>
                  <strong>{pretty(play?.pitchType)}</strong>
                </div>
              )}
              <div>
                <span>{t("level")}</span>
                <strong>{pretty(play?.skillLevel)}</strong>
              </div>
              <div>
                <span>{t("community")}</span>
                <strong>{event.community?.name || "—"}</strong>
              </div>
            </div>

            {play?.displayFrequency ? (
              <p className="muted">
                {t("playMatchFrequency")}: {t(`playFrequency_${play.displayFrequency}`)}
              </p>
            ) : null}

            {play?.pitchContribution ? (
              <p className="muted">
                {t("pitchContribution")}:{" "}
                {play.pitchContribution.kind === "FREE"
                  ? t("pitchContributionFree")
                  : play.pitchContribution.amountMinor && play.pitchContribution.currency
                    ? t("pitchContributionPerPlayer", {
                        amount: new Intl.NumberFormat(language, {
                          style: "currency",
                          currency: play.pitchContribution.currency,
                        }).format(
                          play.pitchContribution.amountMinor /
                            10 ** currencyMinorUnitExponent[play.pitchContribution.currency],
                        ),
                      })
                    : t("pitchContributionTbd")}
              </p>
            ) : null}

            {rsvpLabel ? (
              <div className="play-event-rsvp-state" data-rsvp={rsvp}>
                {rsvp === "CONFIRMED" ? "✓ " : ""}
                {rsvp === "WAITLISTED"
                  ? t("waitlisted")
                  : rsvp === "CONFIRMED"
                    ? t("confirmed")
                    : t("checkedIn")}
              </div>
            ) : null}
            {actions?.reconfirmation.canReconfirm ? (
              <div className="play-reconfirm">
                <p>{t("stillComing")}</p>
                <button
                  className="play-event-primary-action"
                  type="button"
                  disabled={actionPending}
                  onClick={() => void reconfirm()}
                >
                  {actionPending ? t("updating") : t("confirmComing")}
                </button>
              </div>
            ) : actions?.reconfirmation.reconfirmedAt && rsvp === "CONFIRMED" ? (
              <p className="play-reconfirm">{t("spotReconfirmed")}</p>
            ) : null}
            {rsvp === "ATTENDED" ? (
              <div className="play-event-primary-action play-event-primary-action--static">
                {t("checkedIn")}
              </div>
            ) : actions?.canCancelRsvp ? (
              <button
                className="play-event-primary-action"
                type="button"
                disabled={actionPending}
                onClick={() => void leave()}
                style={
                  rsvp === "CONFIRMED"
                    ? {
                        borderColor: "rgba(190, 92, 23, 0.45)",
                        background: "rgba(255, 145, 61, 0.11)",
                        color: "var(--app-warning)",
                        fontSize: "14px",
                        boxShadow: "none",
                      }
                    : undefined
                }
              >
                {actionPending
                  ? t("updating")
                  : rsvp === "WAITLISTED"
                    ? t("leaveWaitlist")
                    : t("cancelRsvp")}
              </button>
            ) : actions?.canJoin ? (
              <button
                className="play-event-primary-action"
                type="button"
                disabled={actionPending || participationLoading}
                onClick={() => void join()}
              >
                {actionPending ? t("joining") : t("joinOneTap")}
              </button>
            ) : null}
            {status ? <p className="success">{status}</p> : null}
            {error ? <p className="error">{error}</p> : null}
          </section>
        )}

        {availablePlayers ? (
          <section className="play-available-players" aria-labelledby="play-available-players">
            <h2 id="play-available-players" dir="auto">
              {t("availablePlayers")}
            </h2>
            {availablePlayers.length ? (
              <ul>
                {availablePlayers.map((player) => (
                  <li key={player.username}>
                    {MatchUserCard ? (
                      <button
                        type="button"
                        className="hooma-touch-action"
                        aria-haspopup="dialog"
                        aria-label={t("openUserCard", { name: player.displayName })}
                        onClick={(click) => {
                          click.currentTarget.focus();
                          setOpenUser({ eventId, username: player.username, openWhistle: false });
                        }}
                      >
                        <bdi>{player.displayName}</bdi>
                        <small>
                          <bdi>@{player.username}</bdi>
                        </small>
                      </button>
                    ) : (
                      <bdi>{player.displayName}</bdi>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">{t("noConfirmed")}</p>
            )}
          </section>
        ) : null}
        {MatchUserCard && cardPerson && openUser ? (
          <MatchUserCard
            person={cardPerson}
            openWhistle={openUser.openWhistle}
            onClose={() => setOpenUser(null)}
          />
        ) : null}

        {(event.place || event.hasVenuePin) && event.status === "PUBLISHED" ? (
          <EventVenueDirections
            key={`${eventId}:${event.place?.id ?? "manual"}`}
            eventId={eventId}
          />
        ) : null}

        <EventWhistleBoard eventId={eventId} />

        {!isWatch ? (
          <section className="play-matchday-hub" aria-labelledby="play-matchday-title">
            <div>
              <p className="eyebrow">{t("matchdayHub")}</p>
              <h2 id="play-matchday-title">{t("actions")}</h2>
            </div>
            <div className="play-matchday-actions">
              <a href={`/events/${eventId}/formation`}>
                <strong>{t("formationBuilder")}</strong>
                <span>
                  {pretty(play?.format)} · {t("buildPositions")}
                </span>
              </a>
              <a href={`/events/${eventId}/chat`}>
                <strong>{t("eventChat")}</strong>
                <span>{t("chatAccess")}</span>
              </a>
              {actions?.canCheckIn ? (
                <a href={`/events/${eventId}/check-in`}>
                  <strong>{t("checkIn")}</strong>
                  <span>{t("checkInHelp")}</span>
                </a>
              ) : actions?.checkInUnavailableReason === "ORGANIZER_RECORDS_PLAY_ATTENDANCE" ? (
                <div>
                  <span>{t("playAttendanceOrganizer")}</span>
                </div>
              ) : actions?.checkInUnavailableReason === "TOO_EARLY" ? (
                <div>
                  <strong>{t("checkIn")}</strong>
                  <span>
                    {t("checkInOpens", {
                      date: new Date(actions.checkInOpensAt).toLocaleString(language),
                    })}
                  </span>
                </div>
              ) : null}
            </div>
            {event.status === "PUBLISHED" && (canManage || rsvp === "CONFIRMED") ? (
              <EventShareControl
                eventId={eventId}
                canShareToCommunity={
                  canManage &&
                  play?.visibility === "OPEN" &&
                  Date.parse(event.startsAt) > Date.now()
                }
              />
            ) : null}
            {event.type === "PLAY" &&
            (event.viewerHasRefereeAssignment === true ||
              canManage ||
              rsvp === "CONFIRMED" ||
              rsvp === "ATTENDED") ? (
              <>
                <Link className="play-again-link" to="/referee/center/record">
                  {t("refereeBoard")}
                </Link>
                <Link
                  className="play-again-link"
                  to={refereeFixtureHref({ type: "PLAY", eventId })}
                >
                  {t("matchRefereeBoard")}
                </Link>
              </>
            ) : null}
            {canManage && event.type === "PLAY" && event.status === "PUBLISHED" ? (
              <EventPreviousPlayersPanel eventId={eventId} />
            ) : null}
            {canManage ? <EventAttendancePanel eventId={eventId} /> : null}
            {canManage && canReplayPlayMatch(event) ? (
              <a className="play-again-link" href={playAgainHref(event.id)}>
                {t("playAgain")}
              </a>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
