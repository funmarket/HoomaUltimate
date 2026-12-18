import { useState } from "react";
import { liveRefereeArabic, liveRefereeEnglish } from "./referee-period-timing";
import type { ReactNode } from "react";
import {
  RefereeEventIcon,
  REFEREE_EVENT_LABEL,
  type RefereeEventKind,
} from "../referee/RefereeEventIcons";
import "./referee-board-card.css";

/**
 * The approved portrait Referee Board card. Presentational: every value comes from the server read model and every
 * control calls a handler the owning panel supplies. A control renders only when its handler exists.
 */
export interface RefereeBoardCardTeam {
  readonly name: string;
  readonly badgeUrl: string | null;
  readonly score: number | null;
  readonly onFieldCount?: number;
}

export interface RefereeBoardCardEvent {
  readonly id: string;
  readonly minute: string;
  readonly title: string;
  readonly detail: string;
  readonly kind: RefereeEventKind;
}

export interface RefereeBoardCardProps {
  readonly hideHero?: boolean;
  readonly scoreboardSupplement?: ReactNode;
  readonly arabic?: boolean;
  readonly minimumLabel?: string | undefined;
  readonly home: RefereeBoardCardTeam;
  readonly away: RefereeBoardCardTeam;
  /** Upper-case phase label, e.g. "SECOND HALF". */
  readonly phaseLabel: string;
  readonly live: boolean;
  readonly hideSubstitution?: boolean;
  readonly paused?: boolean;
  readonly clockLabel: string;
  readonly stoppage: { readonly label: string; readonly running: boolean } | null;
  readonly events: ReadonlyArray<RefereeBoardCardEvent>;
  readonly pending?: boolean;
  readonly onExitConsole?: (() => void) | undefined;
  /** Shown in place of the live controls before kickoff and after full time (kickoff, report). */
  readonly clockControl?: ReactNode | undefined;
  readonly outOfPlay?: ReactNode | undefined;
  readonly stoppageReasonControl?: ReactNode | undefined;
  readonly timingSummary?: ReactNode | undefined;
  readonly onRecordEvent?:
    ((kind: RefereeEventKind, target: HTMLButtonElement) => unknown) | undefined;
  readonly onStartStoppage?: (() => unknown) | undefined;
  readonly onEndStoppage?: (() => unknown) | undefined;
  readonly onOpenAddedTime?: (() => unknown) | undefined;
  readonly onOpenPeriodControls?: (() => unknown) | undefined;
  readonly addedTimeControls?: ReactNode;
  readonly periodControls?: ReactNode;
  /** The open sheet (event picker, added time, period controls), rendered under the controls. */
  readonly sheet?: ReactNode | undefined;
}

const EVENT_ORDER: ReadonlyArray<RefereeEventKind> = ["GOAL", "FOUL", "CARD", "SUB"];

export function RefereeBoardCard(props: RefereeBoardCardProps) {
  const {
    hideHero = false,
    scoreboardSupplement,
    arabic = false,
    minimumLabel,
    home,
    away,
    phaseLabel,
    live,
    hideSubstitution = false,
    paused = false,
    clockLabel,
    stoppage,
    events,
    pending = false,
    onExitConsole,
    clockControl,
    outOfPlay,
    stoppageReasonControl,
    timingSummary,
    onRecordEvent,
    onStartStoppage,
    onEndStoppage,
    onOpenAddedTime,
    onOpenPeriodControls,
    addedTimeControls,
    periodControls,
    sheet,
  } = props;

  const [allEvents, setAllEvents] = useState(false);
  const copy = arabic ? liveRefereeArabic : liveRefereeEnglish;
  const textDirection = arabic ? "rtl" : "ltr";
  return (
    <section
      className="referee-board-card"
      data-paused={paused || undefined}
      dir="ltr"
      lang={arabic ? "ar" : undefined}
      aria-label={copy.board}
    >
      <header className="referee-board-card__header">
        {onExitConsole ? (
          <button
            type="button"
            className="referee-board-card__exit"
            onClick={onExitConsole}
            aria-label="Back to fixture"
            data-console-exit
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 12H5m7-7-7 7 7 7" />
            </svg>
          </button>
        ) : null}
        <div className="referee-board-card__title">
          <WhistleMark />
          <h2 dir={textDirection}>
            {arabic ? (
              copy.board
            ) : (
              <>
                Referee <span>Board</span>
              </>
            )}
          </h2>
        </div>
        {live || paused ? (
          <span className="referee-board-card__live" role="status">
            <span aria-hidden="true" className="referee-board-card__dot" />
            {paused ? copy.paused : copy.live}
          </span>
        ) : null}
      </header>

      {!hideHero ? (
        <RefereeBoardScoreboard
          home={home}
          away={away}
          phaseLabel={phaseLabel}
          clockLabel={clockLabel}
          minimumLabel={minimumLabel}
          arabic={arabic}
          supplement={scoreboardSupplement}
        />
      ) : null}

      {(live && onStartStoppage) || stoppage ? (
        <div className="referee-board-card__stoppage" aria-label={copy.stopwatch}>
          <div className="referee-board-card__stoppage-copy" dir={textDirection}>
            <strong>{copy.stopwatch}</strong>
            <span>{copy.keepsRunning}</span>
          </div>
          <span className="referee-board-card__stoppage-time">{stoppage?.label ?? "00:00"}</span>
          {stoppage?.running ? (
            onEndStoppage ? (
              <button
                type="button"
                className="referee-board-card__pill"
                disabled={pending}
                onClick={onEndStoppage}
              >
                {copy.endStop}
              </button>
            ) : null
          ) : onStartStoppage && live ? (
            <button
              type="button"
              className="referee-board-card__pill"
              disabled={pending}
              onClick={onStartStoppage}
            >
              {copy.startStop}
            </button>
          ) : null}
        </div>
      ) : null}
      {stoppageReasonControl ? (
        <div className="referee-board-card__stoppage-reason" dir={textDirection}>
          {stoppageReasonControl}
        </div>
      ) : null}

      {live && onRecordEvent ? (
        <>
          <div className="referee-board-card__events-grid" role="group" aria-label={copy.record}>
            {EVENT_ORDER.filter((kind) => kind !== "SUB" || !hideSubstitution).map((kind) => (
              <button
                key={kind}
                type="button"
                className={`referee-board-card__event referee-board-card__event--${kind.toLowerCase()}`}
                disabled={pending || !onRecordEvent}
                onClick={(event) => onRecordEvent?.(kind, event.currentTarget)}
                aria-label={arabic ? copy.actions[kind] : REFEREE_EVENT_LABEL[kind]}
              >
                <RefereeEventIcon kind={kind} size={28} />
                <span dir={textDirection}>
                  {arabic ? copy.actions[kind] : REFEREE_EVENT_LABEL[kind]}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        outOfPlay
      )}

      {sheet}

      <section className="referee-board-card__timeline" aria-label={copy.events}>
        <header>
          <h3 dir={textDirection}>{copy.events}</h3>
          {events.length > 8 ? (
            <button
              type="button"
              className="referee-board-panel__action"
              aria-expanded={allEvents}
              onClick={() => setAllEvents((shown) => !shown)}
            >
              {arabic
                ? allEvents
                  ? "آخر اللقطات"
                  : "اللقطات الكل ›"
                : allEvents
                  ? "Recent events"
                  : "All events ›"}
            </button>
          ) : null}
        </header>
        {events.length === 0 ? (
          <p className="referee-board-card__empty" dir={textDirection}>
            {copy.emptyEvents}
          </p>
        ) : (
          <ol aria-label={copy.timeline} tabIndex={0}>
            {(allEvents ? events : events.slice(0, 8)).map((event) => (
              <li key={event.id}>
                <span className="referee-board-card__minute">{event.minute}</span>
                <span className="referee-board-card__event-icon">
                  <RefereeEventIcon kind={event.kind} size={18} />
                </span>
                <span className="referee-board-card__event-copy" dir={textDirection}>
                  <strong>{event.title}</strong>
                  <span>{event.detail}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {(live || paused) && (clockControl || onOpenAddedTime || onOpenPeriodControls) && (
        <>
          <div className="referee-board-card__controls">
            {onOpenAddedTime && (
              <button
                type="button"
                disabled={pending}
                onClick={onOpenAddedTime}
                aria-expanded={Boolean(addedTimeControls)}
              >
                {copy.added}
              </button>
            )}
            {clockControl}
            {addedTimeControls}
            {onOpenPeriodControls && (
              <button
                type="button"
                className="referee-board-card__period-toggle"
                disabled={pending}
                onClick={onOpenPeriodControls}
                aria-expanded={Boolean(periodControls)}
              >
                {copy.periods}
              </button>
            )}
            {periodControls}
          </div>
        </>
      )}
      {timingSummary}
    </section>
  );
}

/** Identical sporting presentation for the official and for authorized, read-only viewers. */
export function RefereeBoardScoreboard({
  home,
  away,
  phaseLabel,
  clockLabel,
  minimumLabel,
  arabic,
  supplement,
}: Pick<
  RefereeBoardCardProps,
  "home" | "away" | "phaseLabel" | "clockLabel" | "minimumLabel" | "arabic"
> & {
  readonly supplement?: ReactNode;
}) {
  const copy = arabic ? liveRefereeArabic : liveRefereeEnglish;
  const textDirection = arabic ? "rtl" : "ltr";
  return (
    <div className="referee-board-card__hero">
      <div className="referee-board-card__phase" dir={textDirection}>
        {phaseLabel}
      </div>
      <div className="referee-board-card__scoreline">
        <TeamBadge team={home} arabic={arabic ?? false} />
        <strong className="referee-board-card__score" aria-label={copy.score}>
          {home.score ?? "–"} : {away.score ?? "–"}
        </strong>
        <TeamBadge team={away} arabic={arabic ?? false} />
      </div>
      <div className="referee-board-card__clock" aria-label={copy.clock}>
        <bdi>{clockLabel}</bdi>
        {minimumLabel && (
          <span className="referee-board-card__minimum" dir={textDirection}>
            {minimumLabel}
          </span>
        )}
      </div>
      {supplement}
    </div>
  );
}

function TeamBadge({
  team,
  arabic,
}: {
  readonly team: RefereeBoardCardTeam;
  readonly arabic: boolean;
}) {
  return (
    <div className="referee-board-card__team">
      {team.badgeUrl ? (
        <img src={team.badgeUrl} alt="" className="referee-board-card__badge" />
      ) : (
        <span
          className="referee-board-card__badge referee-board-card__badge--empty"
          aria-hidden="true"
        >
          {team.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <bdi className="referee-board-card__team-name">{team.name}</bdi>
      {team.onFieldCount !== undefined ? (
        <span className="referee-board-card__on-field" dir={arabic ? "rtl" : "ltr"}>
          <bdi>{team.onFieldCount}</bdi> {arabic ? "في الميدان" : "on the pitch"}
        </span>
      ) : null}
    </div>
  );
}

function WhistleMark() {
  return (
    <svg
      aria-hidden="true"
      width="28"
      height="28"
      viewBox="0 0 24 24"
      className="referee-board-card__whistle"
    >
      <circle cx="9" cy="15" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M13 11 L21 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
