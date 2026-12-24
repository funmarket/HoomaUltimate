import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { lazyWithReload } from "@hooma/ui/lazy";
import { Suspense } from "react";
import { EventWhistleBoard } from "../whistle/HoomaWhistleBoard";
import type { EventParticipationActions, FormationRosterPlayer } from "./api";
import { EventVenueDirections } from "./EventVenueDirections";
import { CheckIcon, MapIcon, PinIcon, PitchIcon } from "./PlayIcons";
import { PlayMatchdayActions } from "./PlayMatchdayActions";
import { PlayMatchFacts } from "./PlayMatchFacts";
import { PlayOrganizerStrip, type CreatorSheetComponent } from "./PlayOrganizerStrip";
import { PlayRoster, type PlayerCardComponent } from "./PlayRoster";

const PlayLiveScore = lazyWithReload(() =>
  import("../officiating/PlayLiveScore").then((m) => ({ default: m.PlayLiveScore })),
);

export type ActiveRsvpState = "CONFIRMED" | "WAITLISTED" | "ATTENDED" | null;

/** The match page of one Play game. Reads and mutations stay with EventDetailPage. */
export function PlayEventDetail({
  event,
  location,
  rsvp,
  actions,
  canManage,
  canJoin,
  pending,
  participationLoading,
  status,
  error,
  players,
  whistleViewer,
  CreatorCard,
  CreatorWhistle,
  PlayerCard,
  onJoin,
  onLeave,
  onReconfirm,
}: {
  readonly event: PublicEvent;
  readonly location: string;
  readonly rsvp: ActiveRsvpState;
  readonly actions: EventParticipationActions | null;
  readonly canManage: boolean;
  readonly canJoin: boolean;
  readonly pending: boolean;
  readonly participationLoading: boolean;
  readonly status: string;
  readonly error: string;
  readonly players: readonly FormationRosterPlayer[];
  readonly whistleViewer?: string | undefined;
  readonly CreatorCard?: CreatorSheetComponent | undefined;
  readonly CreatorWhistle?: CreatorSheetComponent | undefined;
  readonly PlayerCard?: PlayerCardComponent | undefined;
  readonly onJoin: () => void;
  readonly onLeave: () => void;
  readonly onReconfirm: () => void;
}) {
  const { t, language } = useHoomaTranslation("play");
  const startsAt = new Date(event.startsAt);
  const going = `${event._count.rsvps}${event.capacity ? ` / ${event.capacity}` : ""}`;
  const reconfirmation = actions?.reconfirmation;
  const cancelled = event.status === "CANCELLED";
  const area = [event.place?.city, event.place?.houma].filter(
    (name, index, names) => name && names.indexOf(name) === index,
  );

  return (
    <div className="hooma-lane--bleed">
      <div className="play-event-page">
        <header className="play-hero">
          <div className="play-hero__kicker">
            <span>{t("pickupMatch")}</span>
            <span>{t("matchday")}</span>
          </div>
          <div className="play-hero__title">
            <img src="/brand/hooma-play-more.png" width="510" height="512" alt="HOOMA Play More" />
            <h1 dir="auto">{event.title}</h1>
          </div>
          {event.description ? <p dir="auto">{event.description}</p> : null}
          <div className="play-hero__score" aria-label={t("matchEssentials")}>
            <div>
              <strong>
                <bdi>
                  {startsAt.toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" })}
                </bdi>
              </strong>
              <span>
                {startsAt.toLocaleDateString(language, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
            </div>
            <div>
              <strong className="play-hero__going">
                <bdi dir="ltr">{going}</bdi>
              </strong>
              <span>{t("going")}</span>
            </div>
          </div>
        </header>

        {event.creator ? (
          <PlayOrganizerStrip
            key={event.creator.username}
            creator={event.creator}
            whistleViewer={whistleViewer}
            CreatorCard={CreatorCard}
            CreatorWhistle={CreatorWhistle}
          />
        ) : null}

        {cancelled ||
        rsvp ||
        canJoin ||
        actions?.canCancelRsvp ||
        reconfirmation?.canReconfirm ||
        status ||
        error ? (
          <section className="play-panel play-rsvp">
            {cancelled ? (
              <p className="play-rsvp__cancelled" role="status">
                {t("cancelledGame")}
              </p>
            ) : null}
            {rsvp || actions?.canCancelRsvp ? (
              <div className="play-rsvp__row">
                {rsvp ? (
                  <strong className="play-rsvp__state" data-rsvp={rsvp}>
                    {rsvp === "WAITLISTED" ? null : <CheckIcon />}
                    {rsvp === "WAITLISTED"
                      ? t("waitlisted")
                      : rsvp === "CONFIRMED"
                        ? t("confirmed")
                        : t("checkedIn")}
                  </strong>
                ) : null}
                {actions?.canCancelRsvp && rsvp !== "ATTENDED" ? (
                  <button
                    className="play-rsvp__cancel"
                    type="button"
                    disabled={pending}
                    onClick={onLeave}
                  >
                    {pending
                      ? t("updating")
                      : rsvp === "WAITLISTED"
                        ? t("leaveWaitlist")
                        : t("cancelRsvp")}
                  </button>
                ) : null}
              </div>
            ) : null}
            {reconfirmation?.canReconfirm ? (
              <>
                <p>{t("stillComing")}</p>
                <button
                  className="play-event-primary-action"
                  type="button"
                  disabled={pending}
                  onClick={onReconfirm}
                >
                  {pending ? t("updating") : t("confirmComing")}
                </button>
              </>
            ) : reconfirmation?.reconfirmedAt && rsvp === "CONFIRMED" ? (
              <p>{t("spotReconfirmed")}</p>
            ) : null}
            {canJoin && rsvp !== "ATTENDED" && !actions?.canCancelRsvp ? (
              <button
                className="play-event-primary-action"
                type="button"
                disabled={pending || participationLoading}
                onClick={onJoin}
              >
                {pending ? t("joining") : t("joinOneTap")}
              </button>
            ) : null}
            {status ? <p className="success">{status}</p> : null}
            {error ? <p className="error">{error}</p> : null}
          </section>
        ) : null}

        {/* Loaded only around match time: a referee may start a little early. */}
        {startsAt.getTime() - 3_600_000 <= Date.now() ? (
          <Suspense fallback={null}>
            <PlayLiveScore eventId={event.id} />
          </Suspense>
        ) : null}

        <section className="play-panel">
          <div className="play-match-venue">
            <PinIcon />
            <div>
              <h2 dir="auto">{location}</h2>
              {event.place ? <p>{["HOOMA Pitch", ...area].join(" · ")}</p> : null}
            </div>
          </div>
          <div className="play-venue__actions">
            {event.place ? (
              <a
                className="play-match-action play-match-action--center"
                href={`/pitch/${event.place.id}`}
              >
                <PitchIcon />
                {t("viewPitch")}
              </a>
            ) : null}
            {(event.place || event.venuePin) && event.status === "PUBLISHED" ? (
              <EventVenueDirections
                key={`${event.id}:${event.place?.id ?? "manual"}`}
                eventId={event.id}
                summaryClassName="play-match-action play-match-action--center"
                summary={
                  <>
                    <MapIcon />
                    {t("mapAndRoute")}
                  </>
                }
              />
            ) : null}
          </div>
          <PlayMatchFacts event={event} />
        </section>

        <a className="play-lineup-link" href={`/events/${event.id}/formation`}>
          <span>
            <strong>{t("lineupAndChat")}</strong>
            <small>{t("lineupAndChatHelp")}</small>
          </span>
          <span className="play-lineup-link__open">{t("openLineup")}</span>
        </a>

        <PlayRoster players={players} PlayerCard={PlayerCard} going={going} />

        <EventWhistleBoard eventId={event.id} brief />

        <PlayMatchdayActions event={event} rsvp={rsvp} actions={actions} canManage={canManage} />
      </div>
    </div>
  );
}
