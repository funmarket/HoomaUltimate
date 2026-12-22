import { useLayoutEffect, useRef, useState } from "react";
import { footballFormatSchema, FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import type { PitchProposalRsvpStatus } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "../pitch/api";
import { pitchReservationTimeLabel } from "../pitch/pitch-booking-labels";
import { CarIcon } from "../ui/HoomaIcons";
import type { CommunityNowCard as Card, CommunityNowSlide } from "./community-now-model";
import type { JoinState } from "./useCommunityNowJoin";

type PitchCard = Extract<Card, { kind: "PITCH_RENTAL" }>;
type PlayCard = Extract<Card, { kind: "PLAY_MATCH" }>;
export type CommunityNowCopy = Record<
  | "kindPlay"
  | "kindPitch"
  | "kindRide"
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
  | "confirmed"
  | "waiting"
  | "going"
  | "maybe"
  | "notGoing"
  | "answer"
  | "add"
  | "calendar"
  | "pitchError"
  | "passengers"
  | "sourcePlay"
  | "sourcePitch"
  | "sourceRide"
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
} as const;

function CardHeader({ kind, copy }: { readonly kind: Card["kind"]; readonly copy: Copy }) {
  return (
    <p className="community-now__type">
      {kind === "RIDE_NEEDED" ? (
        <CarIcon size={20} />
      ) : (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {kind === "PLAY_MATCH" ? (
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8l4 3-1.5 4.5h-5L8 11l4-3V3m4 8 4.5-1.5m-6 6 3 3.5m-8-3.5L6.5 19M8 11 3.5 9.5" />
            </>
          ) : (
            <>
              <rect x="2.5" y="5" width="19" height="14" rx="1.5" />
              <path d="M12 5v14M2.5 9H6v6H2.5m19-6H18v6h3.5" />
              <circle cx="12" cy="12" r="2.5" />
            </>
          )}
        </svg>
      )}
      <span>{copy[typeLabel[kind]]}</span>
    </p>
  );
}

function Cover({ url }: { readonly url: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return null;
  return (
    <img
      className="community-now__cover"
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

function BoardTime({
  at,
  timeZone,
  locale,
}: {
  readonly at: string;
  readonly timeZone?: string | null;
  readonly locale: string;
}) {
  return (
    <time dateTime={at}>
      {new Date(at).toLocaleString(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        ...(timeZone ? { timeZone } : {}),
      })}
    </time>
  );
}

function PlayDetails({
  card,
  copy,
  locale,
  ready,
  linked,
  stale,
  join,
  onJoin,
}: {
  readonly card: PlayCard;
  readonly copy: Copy;
  readonly locale: string;
  readonly ready: boolean;
  readonly linked: boolean;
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
    <div className="community-now__details">
      <h3 dir="auto">{card.title}</h3>
      <p>
        {linked ? (
          <>
            {copy.kickoff}
            {" · "}
          </>
        ) : null}
        <BoardTime at={card.scheduledAt} timeZone={card.timeZone} locale={locale} />
        {card.venueLabel ? (
          <>
            {" · "}
            <bdi>{card.venueLabel}</bdi>
          </>
        ) : null}
      </p>
      {format || card.availability ? (
        <div className="community-now__facts">
          {format ? (
            <span>
              {format} × {format}
            </span>
          ) : null}
          {remaining !== null ? (
            <span>
              {copy.spots} <bdi>{remaining.toLocaleString(locale)}</bdi>
            </span>
          ) : null}
          {card.availability?.kind === "UNCAPPED" ? <span>{copy.uncapped}</span> : null}
        </div>
      ) : null}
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
        {accepted ? (
          <p className="community-now__status" role="status">
            {status === "JOINED" ? copy.joined : copy.waitlisted}
          </p>
        ) : null}
        {join?.phase === "accepted" && stale ? <p role="status">{copy.availability}</p> : null}
        {join?.phase === "failed" ? <p role="alert">{copy[join.reason]}</p> : null}
        <a className="hooma-touch-action community-now__secondary" href={card.viewGameHref}>
          {copy.viewGame}
        </a>
      </div>
    </div>
  );
}

function PitchDetails({
  card,
  copy,
  locale,
  athletesId,
  linked,
  onChanged,
  onCalendarPromoted,
}: {
  readonly card: PitchCard;
  readonly copy: Copy;
  readonly locale: string;
  readonly athletesId: string | null;
  readonly linked: boolean;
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

  const slot = card.endsAt
    ? pitchReservationTimeLabel(card.scheduledAt, card.endsAt, card.timeZone, locale)
    : null;
  const proposal = athletesId ? card.proposal : null;
  const format = footballFormatSchema.safeParse(card.format);
  const players = format.success
    ? FOOTBALL_FORMAT_PLAYER_COUNTS[format.data].toLocaleString(locale)
    : null;

  return (
    <div className="community-now__details">
      <p className="community-now__status" data-waiting={card.state !== "CONFIRMED"}>
        {card.state === "CONFIRMED" ? copy.confirmed : copy.waiting}
      </p>
      <h3>
        <bdi>{card.placeName}</bdi> · <bdi>{card.fieldName}</bdi>
      </h3>
      <p>
        {linked ? (
          <>
            {copy.pitchSlot}
            {" · "}
          </>
        ) : null}
        {slot ? (
          <time dateTime={card.scheduledAt}>
            {slot.device}
            {slot.venue ? (
              <>
                {" "}
                (<bdi>{slot.venue}</bdi>)
              </>
            ) : null}
          </time>
        ) : (
          <BoardTime at={card.scheduledAt} timeZone={card.timeZone} locale={locale} />
        )}
      </p>
      {players ? (
        <p>
          {players} × {players}
        </p>
      ) : null}
      <a
        className={
          linked
            ? "hooma-touch-action community-now__secondary"
            : "hooma-touch-action hooma-touch-action--primary"
        }
        href={card.viewPitchHref}
      >
        {copy.viewPitch}
      </a>
      {proposal ? (
        proposal.promotedEntryId ? (
          <p>{copy.calendar}</p>
        ) : (
          <div className="community-now__details">
            <p>
              {proposalAnswers.map(([, label], index) => (
                <span key={label}>
                  {index ? " · " : ""}
                  {copy[label]} <bdi>{proposal.counts[label].toLocaleString(locale)}</bdi>
                </span>
              ))}
            </p>
            <div role="group" aria-label={copy.answer} className="community-now__actions">
              {proposalAnswers.map(([status, label]) => (
                <button
                  className="hooma-touch-action"
                  key={status}
                  type="button"
                  disabled={busy}
                  aria-pressed={proposal.myStatus === status}
                  onClick={() => void update(status)}
                >
                  {copy[label]}
                </button>
              ))}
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
  const { language } = useHoomaTranslation();
  const locale = language === "ar" ? "ar-u-nu-arab" : language;
  const { card, linkedPitch } = slide;
  const pitch = card.kind === "PITCH_RENTAL" ? card : linkedPitch;

  return (
    <article className="community-now__card">
      <CardHeader kind={card.kind} copy={copy} />
      {card.kind !== "RIDE_NEEDED" ? <Cover key={card.coverUrl} url={card.coverUrl} /> : null}
      {card.kind === "PLAY_MATCH" ? (
        <PlayDetails
          card={card}
          copy={copy}
          locale={locale}
          ready={playReady}
          linked={linkedPitch !== null}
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
          linked={linkedPitch !== null}
          athletesId={athletesId}
          onChanged={onPitchChanged}
          onCalendarPromoted={onCalendarPromoted}
        />
      ) : null}
      {card.kind === "RIDE_NEEDED" ? (
        <div className="community-now__details">
          <h3 dir="auto">{card.destinationLabel}</h3>
          <p className="community-now__route">
            <bdi>{card.pickupAreaLabel}</bdi>
            <span aria-hidden="true">→</span>
            <bdi>{card.destinationLabel}</bdi>
          </p>
          <div className="community-now__facts">
            <BoardTime at={card.scheduledAt} locale={locale} />
            <span>
              {copy.passengers} <bdi>{card.passengerCount.toLocaleString(locale)}</bdi>
            </span>
          </div>
          <a className="hooma-touch-action hooma-touch-action--primary" href={card.openRideHref}>
            {copy.openRide}
          </a>
        </div>
      ) : null}
    </article>
  );
}
