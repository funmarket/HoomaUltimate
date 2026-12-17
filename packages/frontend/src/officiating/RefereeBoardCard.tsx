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
  readonly home: RefereeBoardCardTeam;
  readonly away: RefereeBoardCardTeam;
  /** Upper-case phase label, e.g. "SECOND HALF". */
  readonly phaseLabel: string;
  readonly live: boolean;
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
  readonly onRecordEvent?: ((kind: RefereeEventKind) => unknown) | undefined;
  readonly onStartStoppage?: (() => unknown) | undefined;
  readonly onEndStoppage?: (() => unknown) | undefined;
  readonly onOpenAddedTime?: (() => unknown) | undefined;
  readonly onOpenPeriodControls?: (() => unknown) | undefined;
  /** The open sheet (event picker, added time, period controls), rendered under the controls. */
  readonly sheet?: ReactNode | undefined;
}

const EVENT_ORDER: ReadonlyArray<RefereeEventKind> = ["GOAL", "FOUL", "CARD", "SUB"];

export function RefereeBoardCard(props: RefereeBoardCardProps) {
  const {
    hideHero = false,
    home,
    away,
    phaseLabel,
    live,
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
    sheet,
  } = props;

  return (
    <section
      className="referee-board-card"
      data-paused={paused || undefined}
      aria-label="Referee Board"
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
          <h2>
            Referee <span>Board</span>
          </h2>
        </div>
        {live || paused ? (
          <span className="referee-board-card__live" role="status">
            <span aria-hidden="true" className="referee-board-card__dot" />
            {paused ? "PAUSED" : "LIVE MATCH"}
          </span>
        ) : null}
      </header>

      {!hideHero ? (
        <div className="referee-board-card__hero">
          <div className="referee-board-card__phase">{phaseLabel}</div>
          <div className="referee-board-card__scoreline">
            <TeamBadge team={home} />
            <strong className="referee-board-card__score" aria-label="Score">
              {home.score ?? "–"} : {away.score ?? "–"}
            </strong>
            <TeamBadge team={away} />
          </div>
          <div className="referee-board-card__clock" aria-label="Match clock">
            {clockLabel}
          </div>
        </div>
      ) : null}

      {(live && onStartStoppage) || stoppage ? (
        <div className="referee-board-card__stoppage" aria-label="Stoppage stopwatch">
          <div className="referee-board-card__stoppage-copy">
            <strong>Stoppage Stopwatch</strong>
            <span>Match clock keeps running.</span>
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
                End stoppage
              </button>
            ) : null
          ) : onStartStoppage && live ? (
            <button
              type="button"
              className="referee-board-card__pill"
              disabled={pending}
              onClick={onStartStoppage}
            >
              Start stoppage
            </button>
          ) : null}
        </div>
      ) : null}
      {stoppageReasonControl ? (
        <div className="referee-board-card__stoppage-reason">{stoppageReasonControl}</div>
      ) : null}

      {timingSummary}

      {live && onRecordEvent ? (
        <>
          <div
            className="referee-board-card__events-grid"
            role="group"
            aria-label="Record an event"
          >
            {EVENT_ORDER.map((kind) => (
              <button
                key={kind}
                type="button"
                className={`referee-board-card__event referee-board-card__event--${kind.toLowerCase()}`}
                disabled={pending || !onRecordEvent}
                onClick={() => onRecordEvent?.(kind)}
                aria-label={REFEREE_EVENT_LABEL[kind]}
              >
                <RefereeEventIcon kind={kind} size={28} />
                <span>{REFEREE_EVENT_LABEL[kind]}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        outOfPlay
      )}

      {sheet}

      <section className="referee-board-card__timeline" aria-label="Match events">
        <header>
          <h3>Match events</h3>
        </header>
        {events.length === 0 ? (
          <p className="referee-board-card__empty">No events recorded yet.</p>
        ) : (
          <ol aria-label="Timeline, latest first">
            {events.map((event) => (
              <li key={event.id}>
                <span className="referee-board-card__minute">{event.minute}</span>
                <span className="referee-board-card__event-icon">
                  <RefereeEventIcon kind={event.kind} size={18} />
                </span>
                <span className="referee-board-card__event-copy">
                  <strong>{event.title}</strong>
                  <span>{event.detail}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {(live || paused) && (clockControl || (live && (onOpenAddedTime || onOpenPeriodControls))) ? (
        <div className="referee-board-card__controls">
          {clockControl}
          {live && onOpenAddedTime ? (
            <button type="button" disabled={pending} onClick={onOpenAddedTime}>
              Added time
            </button>
          ) : null}
          {live && onOpenPeriodControls ? (
            <button type="button" disabled={pending} onClick={onOpenPeriodControls}>
              Period controls
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function TeamBadge({ team }: { readonly team: RefereeBoardCardTeam }) {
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
      <span className="referee-board-card__team-name">{team.name}</span>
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
