import { useLayoutEffect, useRef, useState } from "react";
import { footballFormatSchema, FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import type { PitchProposalRsvpStatus } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "../pitch/api";
import { CarIcon, PinIcon, ShareIcon } from "../ui/HoomaIcons";
import type { CommunityNowCard as Card, CommunityNowSlide } from "./community-now-model";
import type { JoinState } from "./useCommunityNowJoin";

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
} as const;

function CardHeader({
  kind,
  label,
  href,
  copy,
}: {
  readonly kind: Card["kind"];
  readonly label: string;
  readonly href: string;
  readonly copy: Copy;
}) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

  async function copyLink() {
    setResult(null);
    try {
      await navigator.clipboard.writeText(new URL(href, window.location.origin).href);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }

  return (
    <header className="community-now__announcement">
      <p className="community-now__type">
        {kind === "RIDE_NEEDED" || kind === "RIDE_OFFERED" ? (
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
        <span>{label}</span>
      </p>
      {href ? (
        <button
          type="button"
          className="hooma-touch-action community-now__share"
          aria-label={copy.shareLink}
          onClick={() => void copyLink()}
        >
          <ShareIcon size={22} />
        </button>
      ) : null}
      <p className="community-now__copy-status" role="status">
        {result === "copied" ? copy.linkCopied : result === "failed" ? copy.copyError : null}
      </p>
    </header>
  );
}

const bannerArtwork = {
  PLAY_MATCH: "/community-now/hooma-match-day-banner.png",
  PITCH_RENTAL: "/community-now/hooma-pitch-fallback.png",
  RIDE_NEEDED: "/community-now/hooma-ride-banner.png",
  RIDE_OFFERED: "/community-now/hooma-ride-banner.png",
} satisfies Record<Card["kind"], string>;

function Cover({ url, fallback }: { readonly url: string | null; readonly fallback: string }) {
  const [failed, setFailed] = useState(false);
  const src = failed ? fallback : (url ?? fallback);
  return (
    <div className="community-now__banner">
      {src ? <img src={src} alt="" decoding="async" onError={() => setFailed(true)} /> : null}
    </div>
  );
}

function BoardTime({
  at,
  end,
  timeZone,
  locale,
  label,
  relativeTo,
}: {
  readonly at: string;
  readonly end?: string | null;
  readonly timeZone?: string | null;
  readonly locale: string;
  readonly label: string;
  readonly relativeTo?: Pick<PlayCard, "scheduledAt" | "timeZone"> | undefined;
}) {
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const start = new Date(at);
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: zone });
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: zone });
  const crossesDay = end && date.format(start) !== date.format(new Date(end));
  const clock = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    ...(crossesDay ? { day: "numeric", month: "short" } : {}),
    timeZone: zone,
  });
  const zoneLabel = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "short" })
    .formatToParts(start)
    .find(({ type }) => type === "timeZoneName")?.value;

  const time = (
    <time dateTime={at}>{end ? clock.formatRange(start, new Date(end)) : clock.format(start)}</time>
  );
  if (relativeTo) {
    const matchDay = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: relativeTo.timeZone ?? undefined,
    }).format(new Date(relativeTo.scheduledAt));
    return (
      <p>
        {label} ·{" "}
        {!crossesDay && matchDay !== date.format(start) ? <>{date.format(start)} · </> : null}
        {time}
        {zoneLabel ? (
          <>
            {" "}
            · <bdi>{zoneLabel}</bdi>
          </>
        ) : null}
      </p>
    );
  }

  return (
    <div className="community-now__schedule">
      <div className="community-now__date">
        <strong>{date.format(start)}</strong>
        <span>{day.format(start)}</span>
      </div>
      <div className="community-now__clock">
        {time}
        <span>
          {label}
          {zoneLabel ? (
            <>
              {" "}
              · <bdi>{zoneLabel}</bdi>
            </>
          ) : null}
        </span>
      </div>
    </div>
  );
}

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
        <BoardTime
          at={card.scheduledAt}
          timeZone={card.timeZone}
          locale={locale}
          label={copy.kickoff}
        />
        {card.venueLabel ? (
          <>
            <h3 className="community-now__place">
              <PinIcon size={20} />
              <bdi>{card.venueLabel}</bdi>
            </h3>
            <p dir="auto">{card.title}</p>
          </>
        ) : (
          <h3 dir="auto">{card.title}</h3>
        )}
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
          <BoardTime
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
          <BoardTime
            at={card.scheduledAt}
            end={card.endsAt}
            timeZone={card.timeZone}
            locale={locale}
            label={copy.pitchSlot}
          />
          <h3 className="community-now__place">
            <PinIcon size={20} />
            <bdi>{card.placeName}</bdi>
          </h3>
          <p dir="auto">{card.fieldName}</p>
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
  const locale = language === "ar" ? "ar-u-nu-latn" : language;
  const { card, linkedPitch } = slide;
  const pitch = card.kind === "PITCH_RENTAL" ? card : linkedPitch;

  const href =
    card.kind === "PLAY_MATCH"
      ? card.viewGameHref
      : card.kind === "PITCH_RENTAL"
        ? card.viewPitchHref
        : card.openRideHref;
  const label =
    card.kind === "PITCH_RENTAL" && card.state !== "CONFIRMED"
      ? copy.waiting
      : copy[typeLabel[card.kind]];
  const photo = card.kind === "PITCH_RENTAL" ? card.coverUrl : null;

  return (
    <article className="community-now__card" data-kind={card.kind}>
      <Cover key={photo ?? card.kind} url={photo} fallback={bannerArtwork[card.kind]} />
      <CardHeader key={href} kind={card.kind} label={label} href={href} copy={copy} />
      <div className="community-now__body">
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
        {card.kind === "RIDE_NEEDED" || card.kind === "RIDE_OFFERED" ? (
          <>
            <div className="community-now__details">
              <BoardTime at={card.scheduledAt} locale={locale} label={copy.departure} />
              <h3 className="community-now__place community-now__route">
                <PinIcon size={20} />
                <bdi>{card.pickupAreaLabel}</bdi>
                <span aria-hidden="true">→</span>
                <bdi>{card.destinationLabel}</bdi>
              </h3>
              <p>{copy.pickupDestination}</p>
              <div className="community-now__facts">
                <span>
                  {card.kind === "RIDE_OFFERED"
                    ? t(
                        card.availableSeats === 1 ? "nowBoard.rideSeatsOne" : "nowBoard.rideSeats",
                        {
                          seats: card.availableSeats.toLocaleString(locale),
                        },
                      )
                    : t(
                        card.passengerCount === 1
                          ? "nowBoard.rideDemandOne"
                          : "nowBoard.rideDemand",
                        {
                          passengers: card.passengerCount.toLocaleString(locale),
                        },
                      )}
                </span>
              </div>
            </div>
            <div className="community-now__links">
              <a
                className="hooma-touch-action hooma-touch-action--primary"
                href={card.openRideHref}
              >
                {copy.openRide}
              </a>
            </div>
          </>
        ) : null}
      </div>
    </article>
  );
}
