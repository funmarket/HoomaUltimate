import { HoomaBackIcon } from "@hooma/ui/shell";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import {
  createEventApi,
  type EventParticipationActions,
  type EventRsvpState,
  type PublicEvent,
} from "../events/api";
import { HoomaApiError } from "../http";
import { FitSingleLineText } from "../ui/FitSingleLineText";
import {
  CalendarIcon,
  ChevronRightIcon,
  EditIcon,
  InfoIcon,
  MenuIcon,
  PhoneIcon,
  PinIcon,
  ShareIcon,
  UserPlusIcon,
  UsersIcon,
} from "../ui/HoomaIcons";
import { CulturalEventCard } from "../watch/CulturalEventCard";
import { WatchTicket } from "../watch/WatchTicket";
import { createPlacesApi } from "./api";
import { PlaceGallery } from "./PlaceGallery";
import { legacyPitchRedirect } from "./place-detail-navigation";
import { PlaceLocationMap } from "./PlaceLocationMap";
import { hasMapCoordinates, openStreetMapHref } from "./place-map-location";
import { PlaceVenueDirections } from "./PlaceVenueDirections";
import { usePlacesText, type PlacesText } from "./use-places-text";

type PlaceFeedback = { readonly text: string; readonly key: Parameters<PlacesText>[0] };

type ActiveRsvpState = "CONFIRMED" | "WAITLISTED" | "ATTENDED" | null;

const PLACE_EVENT_PAGE_SIZE = 20;

function activeRsvp(status: EventRsvpState | undefined): ActiveRsvpState {
  return status === "CONFIRMED" || status === "WAITLISTED" || status === "ATTENDED" ? status : null;
}

function eventDateParts(
  event: PublicEvent,
  locale?: string,
): {
  date: string;
  time: string;
  day: string;
  month: string;
} {
  const startsAt = new Date(event.startsAt);
  const options = { timeZone: event.timezone } as const;
  try {
    return {
      date: new Intl.DateTimeFormat(locale, {
        weekday: "short",
        day: "2-digit",
        month: "short",
        ...options,
      }).format(startsAt),
      time: new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        ...options,
      }).format(startsAt),
      day: new Intl.DateTimeFormat(locale, { day: "2-digit", ...options }).format(startsAt),
      month: new Intl.DateTimeFormat(locale ?? "en-US", { month: "short", ...options })
        .format(startsAt)
        .toLocaleUpperCase(locale),
    };
  } catch {
    return {
      date: startsAt.toLocaleDateString(locale, {
        weekday: "short",
        day: "2-digit",
        month: "short",
      }),
      time: startsAt.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
      day: String(startsAt.getDate()).padStart(2, "0"),
      month: startsAt
        .toLocaleDateString(locale ?? "en-US", { month: "short" })
        .toLocaleUpperCase(locale),
    };
  }
}

function EventTeamMarks({ event }: { readonly event: PublicEvent }) {
  const details = event.watchDetails;
  if (details?.kind === "CULTURAL") {
    return (
      <span className="place-event-row__teams" aria-hidden="true">
        <span>{details.culturalCategory.slice(0, 1)}</span>
      </span>
    );
  }
  if (details?.kind !== "MATCH")
    return <span className="place-event-row__teams" aria-hidden="true" />;
  return (
    <span className="place-event-row__teams" aria-hidden="true">
      {details.teamOneLogoUrl ? <img src={details.teamOneLogoUrl} alt="" /> : <span />}
      {details.teamTwoLogoUrl ? <img src={details.teamTwoLogoUrl} alt="" /> : <span />}
    </span>
  );
}

export function PlaceDetailPage({ placeId }: { readonly placeId: string }) {
  const { t, language } = usePlacesText();
  const locale = language === "en" ? undefined : language;
  const { transport, protectedError } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const eventsApi = useMemo(() => createEventApi(transport), [transport]);
  const { search } = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(search);
  const [place, setPlace] = useState<PublicPlaceSummary | null>(null);
  const [placeError, setPlaceError] = useState("");
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [eventsNextCursor, setEventsNextCursor] = useState<string | null>(null);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<PublicEvent | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [claimOpen, setClaimOpen] = useState(query.get("claim") === "1");
  const [menuExpanded, setMenuExpanded] = useState(false);
  const [eventsExpanded, setEventsExpanded] = useState(false);
  const [rsvp, setRsvp] = useState<ActiveRsvpState>(null);
  const [participationActions, setParticipationActions] =
    useState<EventParticipationActions | null>(null);
  const [participationLoading, setParticipationLoading] = useState(false);
  const [actionPending, setActionPending] = useState(false);
  const [message, setMessage] = useState<Parameters<PlacesText>[0] | null>(null);
  const [error, setError] = useState<PlaceFeedback | null>(null);
  const [deleting, setDeleting] = useState(false);
  const selectedEventId = query.get("eventId");

  async function loadPlaceEvents(cursor?: string) {
    setEventsLoading(true);
    setEventsError("");
    try {
      const page = await eventsApi.publicWatch({
        placeId,
        ...(cursor ? { cursor } : {}),
        limit: PLACE_EVENT_PAGE_SIZE,
      });
      setEvents((current) => {
        if (!cursor) return page.items;
        const existingIds = new Set(current.map((event) => event.id));
        return [...current, ...page.items.filter((event) => !existingIds.has(event.id))];
      });
      setEventsNextCursor(page.nextCursor);
    } catch (reason) {
      setEventsError(reason instanceof Error ? reason.message : "Unable to load Watch events");
    } finally {
      setEventsLoading(false);
    }
  }

  async function loadSelectedEvent(eventId: string) {
    try {
      const row = await eventsApi.publicDetail(eventId);
      setSelectedEvent(row.type === "WATCH" && row.placeId === placeId ? row : null);
    } catch (reason) {
      setSelectedEvent(null);
      setError({
        text: reason instanceof Error ? reason.message : "Unable to load Watch event",
        key: "loadEvent",
      });
    }
  }

  async function loadParticipation(eventId: string) {
    setParticipationLoading(true);
    try {
      const result = await eventsApi.myRsvp(eventId);
      setRsvp(activeRsvp(result.rsvp?.status));
      setParticipationActions(result.actions);
    } catch (reason) {
      if (reason instanceof HoomaApiError && reason.status === 401) {
        setRsvp(null);
        setParticipationActions(null);
      } else
        setError({
          text: reason instanceof Error ? reason.message : "Unable to load RSVP state",
          key: "loadRsvp",
        });
    } finally {
      setParticipationLoading(false);
    }
  }

  useEffect(() => {
    setPlace(null);
    setPlaceError("");
    setEvents([]);
    setEventsNextCursor(null);
    setSelectedEvent(null);
    setCanManage(false);

    let active = true;
    void placesApi
      .get(placeId)
      .then((row) => {
        if (!active) return;
        // Legacy shared Place URLs must open the actual approved Pitch, except in Watch context.
        const pitchHref = legacyPitchRedirect(row, search);
        if (pitchHref) {
          navigate(pitchHref, { replace: true });
          return;
        }
        setPlace(row);
        void loadPlaceEvents();
        if (selectedEventId) void loadSelectedEvent(selectedEventId);
        void placesApi
          .manage(placeId)
          .then(() => {
            if (active) setCanManage(true);
          })
          .catch((reason) => {
            if (reason instanceof HoomaApiError && [401, 403].includes(reason.status)) return;
          });
      })
      .catch((reason) => {
        if (active)
          setPlaceError(reason instanceof Error ? reason.message : "Unable to load Place");
      });
    return () => {
      active = false;
    };
  }, [eventsApi, placesApi, placeId, selectedEventId, navigate, search]);

  useEffect(() => {
    if (selectedEventId) void loadParticipation(selectedEventId);
    else {
      setRsvp(null);
      setParticipationActions(null);
    }
  }, [selectedEventId]);

  async function refreshSelectedWatchContext() {
    if (!selectedEventId) return;
    await Promise.all([
      loadSelectedEvent(selectedEventId),
      loadParticipation(selectedEventId),
      loadPlaceEvents(),
    ]);
  }

  async function joinSelectedEvent() {
    if (!selectedEventId || actionPending || !participationActions?.canJoin) return;
    setActionPending(true);
    setError(null);
    setMessage(null);
    try {
      const result = await eventsApi.join(selectedEventId);
      setRsvp(result.status);
      setMessage(result.status === "WAITLISTED" ? "waitlisted" : "confirmed");
      await refreshSelectedWatchContext();
    } catch (reason) {
      setError({ text: protectedError(reason, "Unable to join event"), key: "unableJoin" });
    } finally {
      setActionPending(false);
    }
  }

  async function leaveSelectedEvent() {
    if (!selectedEventId || actionPending || !participationActions?.canCancelRsvp) return;
    setActionPending(true);
    setError(null);
    setMessage(null);
    try {
      await eventsApi.cancelRsvp(selectedEventId);
      setRsvp(null);
      setMessage("cancelled");
      await refreshSelectedWatchContext();
    } catch (reason) {
      setError({ text: protectedError(reason, "Unable to leave event"), key: "unableLeave" });
    } finally {
      setActionPending(false);
    }
  }

  async function shareSelectedEvent() {
    if (!selectedEventId) return;
    const url = new URL(`/events/${selectedEventId}`, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: selectedEvent?.title ?? t("shareTitle"), url });
      } else {
        await navigator.clipboard.writeText(url);
        setMessage("copied");
      }
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError({
        text: reason instanceof Error ? reason.message : "Unable to share event",
        key: "unableShare",
      });
    }
  }

  async function claim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setMessage(null);
    try {
      await placesApi.claimOwnership(placeId, {
        evidence: String(data.get("evidence") ?? ""),
      });
      setMessage("claimSent");
      setClaimOpen(false);
    } catch (reason) {
      setError({
        text: protectedError(reason, "Unable to submit ownership claim"),
        key: "unableClaim",
      });
    }
  }

  async function deletePlace() {
    if (deleting || !place) return;
    if (!window.confirm(t("confirmDelete", { name: place.name }))) return;
    setDeleting(true);
    setError(null);
    try {
      await placesApi.archive(placeId);
      window.location.href = "/places";
    } catch (reason) {
      setError({ text: protectedError(reason, "Unable to delete Place"), key: "unableDelete" });
      setDeleting(false);
    }
  }

  if (!place)
    return placeError ? (
      <div className="hooma-lane--content">
        <p className="error">{language === "en" ? placeError : t("loadPlace")}</p>
      </div>
    ) : (
      <div className="hooma-lane--content">
        <p className="status">{t("loadingPlace")}</p>
      </div>
    );

  const selectedDate = selectedEvent ? eventDateParts(selectedEvent, locale) : null;
  const visibleMenuItems = menuExpanded ? place.menuItems : place.menuItems.slice(0, 5);
  const visibleEvents = eventsExpanded ? events : events.slice(0, 2);
  const hasContact = Boolean(place.phone || place.email || place.websiteUrl);

  return (
    <section className="place-detail-page">
      <div className="hooma-lane--content">
        <div className="place-detail-toolbar">
          <Link className="hooma-back-link" to="/watch" aria-label={t("backWatch")}>
            <HoomaBackIcon />
            Watch
          </Link>
          {canManage ? (
            <a className="place-owner-edit" href={`/places/${place.id}/edit?surface=watch`}>
              <EditIcon size={17} />
              {t("editPlace")}
            </a>
          ) : null}
        </div>
      </div>

      {selectedEvent?.watchDetails?.kind === "CULTURAL" ? (
        <div className="hooma-lane--media">
          <CulturalEventCard event={selectedEvent} />
        </div>
      ) : selectedEvent ? (
        <div className="hooma-lane--media">
          <WatchTicket event={selectedEvent} variant="place-detail" />
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <section className="place-detail-hero place-detail-hero--copy-only">
          <div className="place-detail-hero__copy">
            {place.category ? <p className="place-detail-category">{place.category}</p> : null}
            <h1>{place.name}</h1>
            <p className="place-detail-description">{place.description || t("watchTogether")}</p>

            {selectedEvent && selectedDate ? (
              <div className="place-event-summary">
                <span>
                  <UsersIcon /> <strong>{selectedEvent._count.rsvps}</strong> {t("going")}
                </span>
                <span className="place-event-summary__divider" aria-hidden="true" />
                <span>
                  <CalendarIcon /> {selectedDate.date} · {selectedDate.time}
                </span>
                <span className="place-event-summary__divider" aria-hidden="true" />
                <span>
                  {selectedEvent.publisherAuthority === "VERIFIED_PLACE_OWNER"
                    ? t("publisherVenue")
                    : t("publisherCommunity")}
                </span>
              </div>
            ) : null}

            {selectedEvent ? (
              <div className="place-watch-actions">
                {rsvp === "ATTENDED" ? (
                  <div className="place-watch-action place-watch-action--joined">
                    {t("checkedIn")}
                  </div>
                ) : participationActions?.canCancelRsvp ? (
                  <button
                    type="button"
                    className="place-watch-action place-watch-action--primary"
                    disabled={actionPending}
                    onClick={() => void leaveSelectedEvent()}
                  >
                    <UserPlusIcon />
                    {actionPending
                      ? t("updating")
                      : rsvp === "WAITLISTED"
                        ? t("leaveWaitlist")
                        : t("cancelRsvp")}
                  </button>
                ) : participationActions?.canJoin ? (
                  <button
                    type="button"
                    className="place-watch-action place-watch-action--primary"
                    disabled={actionPending || participationLoading}
                    onClick={() => void joinSelectedEvent()}
                  >
                    <UserPlusIcon />
                    {actionPending ? t("joining") : t("joinEvent")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="place-watch-action place-watch-action--secondary"
                  onClick={() => void shareSelectedEvent()}
                >
                  <ShareIcon />
                  {t("shareEvent")}
                </button>
              </div>
            ) : (
              <div className="place-detail-secondary-links">
                {place.phone ? (
                  <a href={`tel:${place.phone}`}>
                    <PhoneIcon size={18} /> {t("call")}
                  </a>
                ) : null}
                {place.websiteUrl ? (
                  <a href={place.websiteUrl} target="_blank" rel="noreferrer">
                    {t("website")}
                  </a>
                ) : null}
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="hooma-lane--content">
        <div className="place-info-grid">
          <article>
            <div className="place-info-card__heading">
              <PinIcon />
              <span>{t("address")}</span>
            </div>
            <strong>{place.address}</strong>
            {place.city ? <span className="place-info-card__secondary">{place.city}</span> : null}
          </article>
          <article>
            <div className="place-info-card__heading">
              <PinIcon />
              <span>{t("neighborhood")}</span>
            </div>
            <strong>{place.houma || "—"}</strong>
            <a
              className="place-info-card__action"
              href={openStreetMapHref(place)}
              target="_blank"
              rel="noreferrer"
            >
              {t("viewMap")}
            </a>
          </article>
          <article>
            <div className="place-info-card__heading">
              <PhoneIcon />
              <span>{t("contact")}</span>
            </div>
            {hasContact ? (
              <div className="place-info-values">
                {place.phone ? <a href={`tel:${place.phone}`}>{place.phone}</a> : null}
                {place.email ? <a href={`mailto:${place.email}`}>{place.email}</a> : null}
                {place.websiteUrl ? (
                  <a href={place.websiteUrl} target="_blank" rel="noreferrer">
                    {t("website")}
                  </a>
                ) : null}
              </div>
            ) : (
              <strong>—</strong>
            )}
            {place.phone ? (
              <a className="place-info-card__action" href={`tel:${place.phone}`}>
                <PhoneIcon size={16} /> {t("call")}
              </a>
            ) : null}
          </article>
          <article>
            <div className="place-info-card__heading">
              <InfoIcon />
              <span>{t("about")}</span>
            </div>
            <strong>{place.description || "—"}</strong>
          </article>
        </div>
      </div>

      {place.images.length || place.imageUrl ? (
        <div className="hooma-lane--media">
          <PlaceGallery place={place} translateLabel={t} />
        </div>
      ) : null}

      {place.menuItems.length ? (
        <div className="hooma-lane--content">
          <section className="place-menu-section" id="place-menu">
            <div className="place-section-heading">
              <h2>
                <MenuIcon /> {t("menu")}
              </h2>
              {place.menuItems.length > 5 ? (
                <button type="button" onClick={() => setMenuExpanded((value) => !value)}>
                  {menuExpanded ? t("less") : t("fullMenu")}
                  <ChevronRightIcon size={18} />
                </button>
              ) : null}
            </div>
            <div className="place-menu-preview">
              {visibleMenuItems.map((item) => (
                <article key={item.id}>
                  <MenuIcon size={22} />
                  <div>
                    <strong>{item.name}</strong>
                    <span>
                      {item.price} {item.currency}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <section className="place-events-section">
          <div className="place-section-heading">
            <h2>
              <CalendarIcon /> {t("upcoming")}
            </h2>
            {events.length > 2 || eventsNextCursor ? (
              <button type="button" onClick={() => setEventsExpanded((value) => !value)}>
                {eventsExpanded ? t("less") : t("all")}
                <ChevronRightIcon size={18} />
              </button>
            ) : null}
            {eventsExpanded && eventsNextCursor ? (
              <button
                type="button"
                disabled={eventsLoading}
                onClick={() => void loadPlaceEvents(eventsNextCursor)}
              >
                {t(eventsLoading ? "loading" : "moreEvents")}
              </button>
            ) : null}
          </div>
          <div className="place-event-list">
            {visibleEvents.map((event) => {
              const date = eventDateParts(event, locale);
              const details = event.watchDetails;
              const match = details?.kind === "MATCH" ? details : null;
              return (
                <Link className="place-event-row" key={event.id} to={`/events/${event.id}`}>
                  <span className="place-event-row__date">
                    <small>{date.month}</small>
                    <strong>{date.day}</strong>
                  </span>
                  <EventTeamMarks event={event} />
                  <span className="place-event-row__match">
                    {match ? (
                      <span className="place-event-row__matchup">
                        <FitSingleLineText
                          className="place-event-row__team-name place-event-row__team-name--one"
                          text={match.teamOneName}
                          minFontSize={10}
                          maxFontSize={24}
                        />
                        <small>VS</small>
                        <FitSingleLineText
                          className="place-event-row__team-name place-event-row__team-name--two"
                          text={match.teamTwoName}
                          minFontSize={10}
                          maxFontSize={24}
                        />
                      </span>
                    ) : (
                      <FitSingleLineText
                        className="place-event-row__legacy-title"
                        text={event.title}
                        minFontSize={11}
                        maxFontSize={20}
                      />
                    )}
                  </span>
                  <span className="place-event-row__attendance">
                    <UsersIcon size={18} />
                    <strong>{event._count.rsvps}</strong> {t("going")}
                  </span>
                  <span className="place-event-row__time">{date.time}</span>
                  <ChevronRightIcon className="place-event-row__chevron" />
                </Link>
              );
            })}
            {!events.length && !eventsLoading && !eventsError ? (
              <p className="muted">{t("emptyEvents")}</p>
            ) : null}
            {eventsError ? (
              <p className="error">{language === "en" ? eventsError : t("loadEvents")}</p>
            ) : null}
          </div>
        </section>
      </div>

      <div className="hooma-lane--content">
        {hasMapCoordinates(place) ? (
          <PlaceVenueDirections placeId={place.id} />
        ) : (
          <PlaceLocationMap place={place} markerSrc="/brand/map-pin-places.svg" />
        )}
      </div>

      {canManage ? (
        <div className="hooma-lane--content">
          <details className="place-owner-tools">
            <summary>{t("management")}</summary>
            <div>
              <a href={`/places/${place.id}/edit?surface=watch`}>
                <EditIcon size={16} /> {t("editPlace")}
              </a>
              <a
                href={`/events/new?type=WATCH&kind=CULTURAL&placeId=${encodeURIComponent(place.id)}`}
              >
                {t("culturalEvent")}
              </a>
              <button type="button" disabled={deleting} onClick={() => void deletePlace()}>
                {deleting ? t("deleting") : t("deletePlace")}
              </button>
            </div>
          </details>
        </div>
      ) : (
        <div className="hooma-lane--content">
          <section className="place-claim-section">
            <button
              type="button"
              className="place-claim-toggle"
              onClick={() => setClaimOpen((value) => !value)}
            >
              {t("claimHeading")}
            </button>
            {claimOpen ? (
              <form className="panel place-claim-form" onSubmit={(event) => void claim(event)}>
                <label>
                  {t("ownershipEvidence")}
                  <textarea name="evidence" minLength={10} required />
                </label>
                <button type="submit">{t("submitClaim")}</button>
              </form>
            ) : null}
          </section>
        </div>
      )}

      {message ? (
        <div className="hooma-lane--content">
          <p className="status">{t(message)}</p>
        </div>
      ) : null}
      {error ? (
        <div className="hooma-lane--content">
          <p className="error">{language === "en" ? error.text : t(error.key)}</p>
        </div>
      ) : null}
    </section>
  );
}
