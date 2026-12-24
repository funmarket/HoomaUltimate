import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { Link } from "react-router-dom";
import type { EventParticipationActions } from "./api";
import { EventAttendancePanel } from "./EventAttendancePanel";
import { EventPreviousPlayersPanel } from "./EventPreviousPlayersPanel";
import { EventShareControl } from "./EventShareControl";
import { canReplayPlayMatch, playAgainHref } from "./play-event-prefill";
import type { ActiveRsvpState } from "./PlayEventDetail";
import { CheckIcon, RefereeIcon, RepeatIcon } from "./PlayIcons";
import { RefereeInviteCopy } from "./RefereeInviteCopy";

/** Check-in, referee, sharing and organizer tools; renders nothing when none applies to the viewer. */
export function PlayMatchdayActions({
  event,
  rsvp,
  actions,
  canManage,
}: {
  readonly event: PublicEvent;
  readonly rsvp: ActiveRsvpState;
  readonly actions: EventParticipationActions | null;
  readonly canManage: boolean;
}) {
  const { t, language } = useHoomaTranslation("play");
  const published = event.status === "PUBLISHED";
  const canShare = published && (canManage || rsvp === "CONFIRMED");
  const canOpenReferee = canManage || rsvp === "CONFIRMED" || rsvp === "ATTENDED";
  const checkInLater = actions?.checkInUnavailableReason === "TOO_EARLY";
  const openToAll =
    event.playDetails?.visibility === "OPEN" && Date.parse(event.startsAt) > Date.now();
  if (!canShare && !canOpenReferee && !actions?.canCheckIn && !checkInLater) return null;

  return (
    <section className="play-panel" aria-labelledby="play-matchday-title">
      <h2 id="play-matchday-title">{t("matchday")}</h2>
      <div className="play-match-actions">
        {actions?.canCheckIn ? (
          <a
            className="play-match-action play-match-action--wide"
            href={`/events/${event.id}/check-in`}
          >
            <CheckIcon />
            <span>
              {t("checkIn")}
              <small>{t("checkInHelp")}</small>
            </span>
          </a>
        ) : checkInLater ? (
          <p className="play-actions__note">
            <strong>{t("checkIn")}</strong>{" "}
            {t("checkInOpens", {
              date: new Date(actions.checkInOpensAt).toLocaleString(language),
            })}
          </p>
        ) : null}
        {canOpenReferee ? (
          <Link
            className="play-match-action"
            to={`/events/${encodeURIComponent(event.id)}/referee`}
          >
            <RefereeIcon />
            Referee Board
          </Link>
        ) : null}
        {canManage && canReplayPlayMatch(event) ? (
          <Link className="play-match-action" to={playAgainHref(event.id)}>
            <RepeatIcon />
            {t("playAgain")}
          </Link>
        ) : null}
        {canShare ? (
          <EventShareControl
            eventId={event.id}
            canShareToHomeNow={!!actions?.isCreator && openToAll}
            canPlaceInCommunity={canManage && openToAll}
          />
        ) : null}
        {canManage && published ? <RefereeInviteCopy eventId={event.id} /> : null}
        {canManage && published ? <EventPreviousPlayersPanel eventId={event.id} /> : null}
        {canManage ? <EventAttendancePanel eventId={event.id} /> : null}
      </div>
    </section>
  );
}
