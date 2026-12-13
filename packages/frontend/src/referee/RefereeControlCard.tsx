import type { ReactNode } from "react";
import { TeamBadge, YellowCardIcon } from "@hooma/ui";
import "./referee.css";

/**
 * Presentational referee room card. It owns no data and makes no requests: the domain that owns
 * the fixture supplies every value and every command. A missing command renders its control
 * disabled, so nothing looks actionable before the owning domain has wired it.
 */

export type RefereeMatchState = "SCHEDULED" | "READY" | "LIVE" | "HALF_TIME" | "FULL_TIME";
export type RefereeEventKind = "GOAL" | "FOUL" | "CARD" | "SUB";

export interface RefereeSide {
  readonly name: string;
  readonly badgeUrl: string | null;
  readonly score: number | null;
}

export interface RefereeTimelineItem {
  readonly id: string;
  readonly minute: string;
  readonly label: string;
  readonly detail: string;
  readonly kind: RefereeEventKind;
}

export interface RefereeControlCardProps {
  readonly home: RefereeSide;
  readonly away: RefereeSide;
  readonly matchState: RefereeMatchState;
  /** Overrides the state label on the scoreboard, e.g. "Second half". */
  readonly periodLabel?: string | undefined;
  /** The match clock as shown, e.g. "82:14". */
  readonly clockLabel: string;
  /** What the clock is doing, e.g. "Running match clock" or "Not started". */
  readonly clockNote: string;
  readonly kickoffLabel: string;
  readonly venueLabel: string | null;
  /** Whether a referee is active for this fixture. Activation is optional per fixture. */
  readonly refereeEnabled: boolean;
  readonly refereeName: string | null;
  /** The running stoppage stopwatch, or null when no stoppage is being logged. */
  readonly stoppage: { readonly elapsedLabel: string } | null;
  readonly timeline: ReadonlyArray<RefereeTimelineItem>;
  readonly pending?: boolean;
  readonly onToggleReferee?: ((enabled: boolean) => void) | undefined;
  readonly onKickoff?: (() => void) | undefined;
  readonly onRecordEvent?: ((kind: RefereeEventKind) => void) | undefined;
  readonly onEndStoppage?: (() => void) | undefined;
  readonly onOpenAddedTime?: (() => void) | undefined;
  readonly onOpenPeriodControls?: (() => void) | undefined;
  readonly onStartSecondHalf?: (() => void) | undefined;
}

const STATE_LABEL: Record<RefereeMatchState, string> = {
  SCHEDULED: "Scheduled",
  READY: "Ready",
  LIVE: "Live",
  HALF_TIME: "Half-time",
  FULL_TIME: "Full time",
};

const EVENT_BUTTONS: ReadonlyArray<{ kind: RefereeEventKind; label: string; mark: ReactNode }> = [
  { kind: "GOAL", label: "Goal", mark: "+" },
  { kind: "FOUL", label: "Foul", mark: "!" },
  { kind: "CARD", label: "Card", mark: <YellowCardIcon size={16} /> },
  { kind: "SUB", label: "Sub", mark: "⇄" },
];

function Side({ side }: { side: RefereeSide }) {
  return (
    <div className="referee-card__side">
      <TeamBadge name={side.name} src={side.badgeUrl} />
      <span className="referee-card__team">{side.name}</span>
    </div>
  );
}

export function RefereeControlCard(props: RefereeControlCardProps) {
  const {
    home,
    away,
    matchState,
    periodLabel,
    clockLabel,
    clockNote,
    kickoffLabel,
    venueLabel,
    refereeEnabled,
    refereeName,
    stoppage,
    timeline,
    pending = false,
    onToggleReferee,
    onKickoff,
    onRecordEvent,
    onEndStoppage,
    onOpenAddedTime,
    onOpenPeriodControls,
    onStartSecondHalf,
  } = props;

  return (
    <section className="referee-card" aria-label="Referee room">
      <header>
        <h2 className="referee-card__heading">Referee room</h2>
        <p className="referee-card__muted">
          {refereeEnabled
            ? `${refereeName ?? "Assigned referee"} · Fixture official`
            : "Optional · off for this fixture"}
        </p>
      </header>

      <div className="referee-card__scoreboard" data-state={matchState}>
        <span className="referee-card__state">{periodLabel ?? STATE_LABEL[matchState]}</span>
        <div className="referee-card__score">
          <Side side={home} />
          <strong aria-label="Score">
            {home.score ?? "–"} : {away.score ?? "–"}
          </strong>
          <Side side={away} />
        </div>
        <p className="referee-card__clock">{clockLabel}</p>
        <p className="referee-card__muted">{clockNote}</p>
      </div>

      <div className="referee-card__toggle">
        <div>
          <p className="referee-card__title">Referee for this fixture</p>
          <p className="referee-card__muted">
            {refereeEnabled
              ? "Only this official sees the live tools."
              : "Optional. Off means the result is recorded without live tools."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={refereeEnabled}
          className="referee-card__switch"
          disabled={!onToggleReferee || pending}
          onClick={() => onToggleReferee?.(!refereeEnabled)}
        >
          {refereeEnabled ? "On" : "Off"}
        </button>
      </div>

      {refereeEnabled && matchState === "READY" ? (
        <div className="referee-card__block">
          <p className="referee-card__muted">
            {kickoffLabel}
            {venueLabel ? ` · ${venueLabel}` : ""}
          </p>
          <button
            type="button"
            className="referee-card__primary"
            disabled={!onKickoff || pending}
            onClick={() => onKickoff?.()}
          >
            Kick off
          </button>
          <p className="referee-card__muted">Kick-off starts the official match clock.</p>
        </div>
      ) : null}

      {refereeEnabled && matchState === "HALF_TIME" ? (
        <div className="referee-card__block">
          <p className="referee-card__muted">Next period starts only on your command.</p>
          <button
            type="button"
            className="referee-card__primary"
            disabled={!onStartSecondHalf || pending}
            onClick={() => onStartSecondHalf?.()}
          >
            Start second half
          </button>
        </div>
      ) : null}

      {refereeEnabled && matchState === "LIVE" ? (
        <>
          {stoppage ? (
            <div className="referee-card__stoppage">
              <div className="referee-card__stoppage-head">
                <p className="referee-card__title">Stoppage stopwatch</p>
                <span className="referee-card__stopwatch">{stoppage.elapsedLabel}</span>
              </div>
              <p className="referee-card__muted">Match clock keeps running.</p>
              <button
                type="button"
                className="referee-card__link"
                disabled={!onEndStoppage || pending}
                onClick={() => onEndStoppage?.()}
              >
                End stoppage ›
              </button>
            </div>
          ) : null}

          <h3 className="referee-card__section">Record an event</h3>
          <div className="referee-card__events" role="group" aria-label="Record an event">
            {EVENT_BUTTONS.map((item) => (
              <button
                key={item.kind}
                type="button"
                className="referee-card__event"
                disabled={!onRecordEvent || pending}
                onClick={() => onRecordEvent?.(item.kind)}
              >
                <span aria-hidden="true">{item.mark}</span>
                {item.label}
              </button>
            ))}
          </div>

          {timeline.length > 0 ? (
            <ol className="referee-card__timeline" aria-label="Timeline, latest first">
              {timeline.map((item) => (
                <li key={item.id}>
                  <span className="referee-card__minute">{item.minute}</span>
                  <span>
                    <strong>{item.label}</strong>
                    <span className="referee-card__muted">{item.detail}</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : null}

          <button
            type="button"
            className="referee-card__secondary"
            disabled={!onOpenAddedTime}
            onClick={() => onOpenAddedTime?.()}
          >
            Added time ›
          </button>
          <button
            type="button"
            className="referee-card__secondary"
            disabled={!onOpenPeriodControls}
            onClick={() => onOpenPeriodControls?.()}
          >
            Period controls ›
          </button>
        </>
      ) : null}

      {!refereeEnabled ? (
        <p className="referee-card__muted">
          Results can still be recorded by the organizer for this fixture.
        </p>
      ) : null}
    </section>
  );
}
