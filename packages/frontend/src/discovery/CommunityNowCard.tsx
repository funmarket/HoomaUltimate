import { Link } from "react-router-dom";
import { useLayoutEffect, useRef, useState } from "react";
import { footballFormatSchema, FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import type { PitchProposalRsvpStatus } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "../pitch/api";
import type { CommunityNowCard as Card, CommunityNowSlide } from "./community-now-model";
import type { JoinState } from "./useCommunityNowJoin";
import {
  NowCardFrame,
  nowCardLocale,
  NowCardRideRoute,
  NowCardTime,
  NowCardVenueTitle,
} from "./NowCardPresentation";

type PitchCard = Extract<Card, { kind: "PITCH_RENTAL" }>;
type PlayCard = Extract<Card, { kind: "PLAY_MATCH" }>;
export type CommunityNowCopy = Record<
  | "shareLink"
  | "linkCopied"
  | "copyError"
  | "departure"
  | "pickupDestination"
  | "kindPlay"
  | "kindPitch"
  | "kindRide"
  | "kindRideOffered"
  | "kindVenue"
  | "openVenue"
  | "kickoff"
  | "pitchSlot"
  | "join"
  | "joinWaitlist"
  | "joining"
  | "joined"
  | "waitlisted"
  | "viewGame"
  | "viewPitch"
  | "openRide"
  | "uncapped"
  | "spots"
  | "full"
  | "closed"
  | "error"
  | "availability"
  | "waiting"
  | "going"
  | "maybe"
  | "notGoing"
  | "answer"
  | "add"
  | "calendar"
  | "pitchError"
  | "sourcePlay"
  | "sourcePitch"
  | "sourceRide"
  | "sourceVenues"
  | "boardDenied"
  | "boardLoading"
  | "boardEmpty"
  | "boardFailed"
  | "boardStale"
  | "boardRetry"
  | "boardActivities"
  | "boardPrevious"
  | "boardNext"
  | "boardVisible",
  string
>;
type Copy = CommunityNowCopy;

const proposalAnswers = [
  ["GOING", "going"],
  ["MAYBE", "maybe"],
  ["NOT_GOING", "notGoing"],
] as const;

const typeLabel = {
  PLAY_MATCH: "kindPlay",
  PITCH_RENTAL: "kindPitch",
  RIDE_NEEDED: "kindRide",
  RIDE_OFFERED: "kindRideOffered",
  VENUE_OPEN_MATCH: "kindVenue",
} as const;

const bannerArtwork = {
  PLAY_MATCH: "/community-now/hooma-match-day-banner.webp",
  PITCH_RENTAL: "/community-now/hooma-pitch-fallback.webp",
  RIDE_NEEDED: "/community-now/hooma-ride-banner.webp",
  RIDE_OFFERED: "/community-now/hooma-ride-banner.webp",
  VENUE_OPEN_MATCH: "",
} satisfies Record<Card["kind"], string>;

function PlayDetails({
  card,
  linkedPitch,
  copy,
  locale,
  ready,
  stale,
  join,
  onJoin,
}: {
  readonly card: PlayCard;
  readonly linkedPitch: PitchCard | null;
  readonly copy: Copy;
  readonly locale: string;
  readonly ready: boolean;
  readonly stale: boolean;
  readonly join: JoinState | undefined;
  readonly onJoin: (eventId: string) => Promise<void>;
}) {
  const status =
    card.joinStatus === "JOINED" || card.joinStatus === "WAITLISTED"
      ? card.joinStatus
      : join?.phase === "accepted"
        ? join.status
        : card.joinStatus;
  const eligible = status === "CAN_JOIN" || status === "CAN_WAITLIST";
  const pending = join?.phase === "pending";
  const accepted = status === "JOINED" || status === "WAITLISTED";
  const remaining = card.availability?.kind === "LIMITED" ? card.availability.remainingSeats : null;
  const format = card.format
    ? FOOTBALL_FORMAT_PLAYER_COUNTS[card.format].toLocaleString(locale)
    : null;

  return (
    <>
      <div className="community-now__details">
        <NowCardTime
          at={card.scheduledAt}
          timeZone={card.timeZone}
          locale={locale}
          label={copy.kickoff}
        />
        <NowCardVenueTitle venue={card.venueLabel} title={card.title} />
        <div className="community-now__facts">
          {accepted ? (
            <span role="status">{status === "JOINED" ? copy.joined : copy.waitlisted}</span>
          ) : null}
          {remaining === 0 ? <span>{copy.full}</span> : null}
          {remaining !== null && remaining > 0 ? (
            <span>
              {copy.spots} <bdi>{remaining.toLocaleString(locale)}</bdi>
            </span>
          ) : null}
          {card.availability?.kind === "UNCAPPED" ? <span>{copy.uncapped}</span> : null}
          {format ? (
            <span>
              <bdi>
                {format} × {format}
              </bdi>
            </span>
          ) : null}
        </div>
      </div>
      <div className="community-now__links">
        {eligible && !(join?.phase === "failed" && join.reason === "closed") ? (
          <button
            type="button"
            className="hooma-touch-action hooma-touch-action--primary"
            disabled={pending || !ready}
            onClick={() => void onJoin(card.id)}
          >
            {pending ? copy.joining : status === "CAN_WAITLIST" ? copy.joinWaitlist : copy.join}
          </button>
        ) : null}
        {join?.phase === "accepted" && stale ? <p role="status">{copy.availability}</p> : null}
        {join?.phase === "failed" ? <p role="alert">{copy[join.reason]}</p> : null}
        <div className="community-now__view-links">
          <a className="hooma-touch-action community-now__secondary" href={card.viewGameHref}>
            {copy.viewGame}
          </a>
          {linkedPitch ? (
            <a
              className="hooma-touch-action community-now__secondary"
              href={linkedPitch.viewPitchHref}
            >
              {copy.viewPitch}
            </a>
          ) : null}
        </div>
      </div>
    </>
  );
}

function PitchDetails({
  card,
  copy,
  locale,
  athletesId,
  match,
  onChanged,
  onCalendarPromoted,
}: {
  readonly card: PitchCard;
  readonly copy: Copy;
  readonly locale: string;
  readonly athletesId: string | null;
  readonly match: PlayCard | null;
  readonly onChanged: () => Promise<void>;
  readonly onCalendarPromoted: (() => void) | undefined;
}) {
  const { transport } = useHoomaFrontend();
  const pending = useRef(false);
  const mounted = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function update(answer?: PitchProposalRsvpStatus) {
    if (!athletesId || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    const api = createPitchApi(transport);
    try {
      if (answer) await api.answerProposal(athletesId, card.id, answer);
      else await api.promoteProposal(athletesId, card.id);
      if (mounted.current) {
        if (!answer) onCalendarPromoted?.();
        await onChanged();
      }
    } catch {
      if (mounted.current) setError(true);
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const proposal = athletesId ? card.proposal : null;
  const format = footballFormatSchema.safeParse(card.format);
  const players = format.success
    ? FOOTBALL_FORMAT_PLAYER_COUNTS[format.data].toLocaleString(locale)
    : null;

  return (
    <>
      {match ? (
        <div className="community-now__details community-now__linked-slot">
          <NowCardTime
            at={card.scheduledAt}
            end={card.endsAt}
            timeZone={card.timeZone}
            locale={locale}
            label={copy.pitchSlot}
            relativeTo={match}
          />
          <p>
            <bdi>{card.placeName}</bdi> · <bdi>{card.fieldName}</bdi>
            {card.state !== "CONFIRMED" ? <> · {copy.waiting}</> : null}
          </p>
        </div>
      ) : (
        <div className="community-now__details">
          <NowCardTime
            at={card.scheduledAt}
            end={card.endsAt}
            timeZone={card.timeZone}
            locale={locale}
            label={copy.pitchSlot}
          />
          <NowCardVenueTitle venue={card.placeName} title={card.fieldName} />
          {players ? (
            <div className="community-now__facts">
              <span>
                <bdi>
                  {players} × {players}
                </bdi>
              </span>
            </div>
          ) : null}
        </div>
      )}
      {!match || proposal || error ? (
        <div className="community-now__links">
          {!match ? (
            <a className="hooma-touch-action hooma-touch-action--primary" href={card.viewPitchHref}>
              {copy.viewPitch}
            </a>
          ) : null}
          {proposal ? (
            proposal.promotedEntryId ? (
              <p>{copy.calendar}</p>
            ) : (
              <div className={match ? "community-now__compact-proposal" : "community-now__details"}>
                {!match ? (
                  <p>
                    {proposalAnswers.map(([, label], index) => (
                      <span key={label}>
                        {index ? " · " : ""}
                        {copy[label]} <bdi>{proposal.counts[label].toLocaleString(locale)}</bdi>
                      </span>
                    ))}
                  </p>
                ) : null}
                <div role="group" aria-label={copy.answer} className="community-now__actions">
                  {proposalAnswers.map(([status, label]) => {
                    const count = proposal.counts[label].toLocaleString(locale);
                    return (
                      <button
                        className="hooma-touch-action"
                        key={status}
                        type="button"
                        disabled={busy}
                        aria-label={match ? copy[label] : undefined}
                        aria-description={match ? count : undefined}
                        aria-pressed={proposal.myStatus === status}
                        onClick={() => void update(status)}
                      >
                        {copy[label]}
                        {match ? <bdi aria-hidden="true">{count}</bdi> : null}
                      </button>
                    );
                  })}
                </div>
                {proposal.canPromote ? (
                  <button
                    className="hooma-touch-action"
                    type="button"
                    disabled={busy}
                    onClick={() => void update()}
                  >
                    {copy.add}
                  </button>
                ) : null}
              </div>
            )
          ) : null}
          {error ? <p role="alert">{copy.pitchError}</p> : null}
        </div>
      ) : null}
    </>
  );
}

export function CommunityNowCard({
  slide,
  copy,
  athletesId,
  playReady,
  playStale,
  playJoin,
  onJoinPlay,
  onPitchChanged,
  onCalendarPromoted,
}: {
  readonly slide: CommunityNowSlide;
  readonly copy: Copy;
  readonly athletesId: string | null;
  readonly playReady: boolean;
  readonly playStale: boolean;
  readonly playJoin: JoinState | undefined;
  readonly onJoinPlay: (eventId: string) => Promise<void>;
  readonly onPitchChanged: () => Promise<void>;
  readonly onCalendarPromoted: (() => void) | undefined;
}) {
  const { language, t } = useHoomaTranslation();
  const locale = nowCardLocale(language);
  const { card, linkedPitch } = slide;
  const pitch = card.kind === "PITCH_RENTAL" ? card : linkedPitch;

  const href =
    card.kind === "PLAY_MATCH"
      ? card.viewGameHref
      : card.kind === "PITCH_RENTAL"
        ? card.viewPitchHref
        : card.kind === "VENUE_OPEN_MATCH"
          ? card.viewVenueHref
          : card.openRideHref;
  const label =
    card.kind === "PITCH_RENTAL" && card.state !== "CONFIRMED"
      ? copy.waiting
      : copy[typeLabel[card.kind]];
  const photo =
    card.kind === "PITCH_RENTAL" || card.kind === "VENUE_OPEN_MATCH" ? card.coverUrl : null;

  return (
    <NowCardFrame
      kind={card.kind}
      href={href}
      label={label}
      copy={copy}
      cover={{ url: photo, fallback: bannerArtwork[card.kind] }}
    >
      {card.kind === "PLAY_MATCH" ? (
        <PlayDetails
          card={card}
          linkedPitch={linkedPitch}
          copy={copy}
          locale={locale}
          ready={playReady}
          stale={playStale}
          join={playJoin}
          onJoin={onJoinPlay}
        />
      ) : null}
      {pitch ? (
        <PitchDetails
          key={pitch.id}
          card={pitch}
          copy={copy}
          locale={locale}
          match={card.kind === "PLAY_MATCH" ? card : null}
          athletesId={athletesId}
          onChanged={onPitchChanged}
          onCalendarPromoted={onCalendarPromoted}
        />
      ) : null}
      {card.kind === "VENUE_OPEN_MATCH" ? (
        <>
          <div className="community-now__details">
            <NowCardTime
              at={card.scheduledAt}
              end={card.endsAt}
              timeZone={card.timeZone}
              locale={locale}
              label={copy.kickoff}
            />
            <NowCardVenueTitle venue={card.placeName} title={card.title} />
            <div className="community-now__facts">
              <span>
                {copy.spots} <bdi>{card.remaining.toLocaleString(locale)}</bdi>
              </span>
            </div>
          </div>
          <div className="community-now__links">
            <Link
              className="hooma-touch-action hooma-touch-action--primary"
              to={card.viewVenueHref}
            >
              {copy.openVenue}
            </Link>
          </div>
        </>
      ) : null}
      {card.kind === "RIDE_NEEDED" || card.kind === "RIDE_OFFERED" ? (
        <>
          <div className="community-now__details">
            <NowCardTime at={card.scheduledAt} locale={locale} label={copy.departure} />
            <NowCardRideRoute
              pickup={card.pickupAreaLabel}
              destination={card.destinationLabel}
              caption={copy.pickupDestination}
            />
            <div className="community-now__facts">
              <span>
                {card.kind === "RIDE_OFFERED"
                  ? t(card.availableSeats === 1 ? "nowBoard.rideSeatsOne" : "nowBoard.rideSeats", {
                      seats: card.availableSeats.toLocaleString(locale),
                    })
                  : t(
                      card.passengerCount === 1 ? "nowBoard.rideDemandOne" : "nowBoard.rideDemand",
                      {
                        passengers: card.passengerCount.toLocaleString(locale),
                      },
                    )}
              </span>
            </div>
          </div>
          <div className="community-now__links">
            <a className="hooma-touch-action hooma-touch-action--primary" href={card.openRideHref}>
              {copy.openRide}
            </a>
          </div>
        </>
      ) : null}
    </NowCardFrame>
  );
}
