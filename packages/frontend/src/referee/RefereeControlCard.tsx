import type { ReactNode } from "react";
import { YellowCardIcon } from "@hooma/ui";
import "./referee.css";

/**
 * Presentational referee control card. It owns no data and makes no requests: the domain that owns
 * the fixture supplies every value and every command. A missing command renders its control
 * disabled, so nothing looks actionable before the owning domain has wired it.
 */

export type RefereeMatchState = "SCHEDULED" | "READY" | "LIVE" | "HALF_TIME" | "FULL_TIME";
export type RefereeEventKind = "GOAL" | "FOUL" | "CARD" | "SUB";

export interface RefereeSide {
  readonly name: string;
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
  readonly clockLabel: string;
  readonly kickoffLabel: string;
  readonly venueLabel: string | null;
  /** Whether a referee is active for this fixture. Activation is optional per fixture. */
  readonly refereeEnabled: boolean;
  readonly refereeName: string | null;
  readonly timeline: ReadonlyArray<RefereeTimelineItem>;
  readonly pending?: boolean;
  readonly onToggleReferee?: ((enabled: boolean) => void) | undefined;
  readonly onKickoff?: (() => void) | undefined;
  readonly onRecordEvent?: ((kind: RefereeEventKind) => void) | undefined;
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
  { kind: "CARD", label: "Card", mark: <YellowCardIcon size={16} aria-hidden="true" /> },
  { kind: "SUB", label: "Sub", mark: "⇄" },
];

export function RefereeControlCard(props: RefereeControlCardProps) {
  const {
    home,
    away,
    matchState,
    clockLabel,
    kickoffLabel,
    venueLabel,
    refereeEnabled,
    refereeName,
    timeline,
    pending = false,
    onToggleReferee,
    onKickoff,
    onRecordEvent,
    onOpenAddedTime,
    onOpenPeriodControls,
    onStartSecondHalf,
  } = props;

  return (
    <section className="referee-card panel" aria-label="Referee control">
      <header className="referee-card__scoreboard" data-state={matchState}>
        <span className="referee-card__state">{STATE_LABEL[matchState]}</span>
        <div className="referee-card__score">
          <span className="referee-card__team">{home.name}</span>
          <strong aria-label="Score">
            {home.score ?? "–"} : {away.score ?? "–"}
          </strong>
          <span className="referee-card__team">{away.name}</span>
        </div>
        <p className="referee-card__clock">
          {clockLabel}
          {venueLabel ? ` · ${venueLabel}` : ""}
        </p>
      </header>

      <div className="referee-card__toggle">
        <div>
          <p className="referee-card__title">Referee for this fixture</p>
          <p className="referee-card__muted">
            {refereeEnabled
              ? `${refereeName ?? "Assigned referee"} · only this official sees the live tools`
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
          <p className="referee-card__muted">Kick-off {kickoffLabel}</p>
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
        <div className="referee-card__block">
          <p className="referee-card__title">Record an event</p>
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
          <div className="referee-card__links">
            <button
              type="button"
              className="referee-card__secondary"
              disabled={!onOpenAddedTime}
              onClick={() => onOpenAddedTime?.()}
            >
              Added time
            </button>
            <button
              type="button"
              className="referee-card__secondary"
              disabled={!onOpenPeriodControls}
              onClick={() => onOpenPeriodControls?.()}
            >
              Period controls
            </button>
          </div>
        </div>
      ) : null}

      {!refereeEnabled ? (
        <p className="referee-card__muted">
          Results can still be recorded by the organizer for this fixture.
        </p>
      ) : null}
    </section>
  );
}
