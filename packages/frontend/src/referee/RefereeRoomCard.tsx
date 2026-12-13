import { TeamBadge } from "@hooma/ui";
import { REFEREE_EVENT_LABEL, RefereeEventIcon, type RefereeEventKind } from "./RefereeEventIcons";
import "./referee.css";

/**
 * The assigned official's live room. Presentational: it owns no data and makes no requests, and it
 * carries no activation or assignment controls, which belong to the organizer's own surface. The
 * domain that owns the fixture supplies every value and every command; a missing command renders its
 * control disabled, so nothing looks actionable before it is wired.
 */

export type { RefereeEventKind } from "./RefereeEventIcons";
export type RefereeMatchState = "READY" | "LIVE" | "HALF_TIME" | "FULL_TIME";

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

export interface RefereeRoomCardProps {
  readonly home: RefereeSide;
  readonly away: RefereeSide;
  readonly matchState: RefereeMatchState;
  /** The period shown above the score, e.g. "Second half". */
  readonly periodLabel: string;
  /** The match clock as shown, e.g. "82:14". */
  readonly clockLabel: string;
  /** What the clock is doing, e.g. "Running match clock" or "Before kickoff". */
  readonly clockNote: string;
  readonly refereeName: string;
  /** Kick-off time and venue, shown only before the match starts. */
  readonly kickoffLabel: string;
  /** The running stoppage stopwatch, or null when no stoppage is being logged. */
  readonly stoppage: { readonly elapsedLabel: string } | null;
  /** Latest first. */
  readonly timeline: ReadonlyArray<RefereeTimelineItem>;
  readonly pending?: boolean;
  readonly onKickoff?: (() => void) | undefined;
  readonly onStartSecondHalf?: (() => void) | undefined;
  readonly onRecordEvent?: ((kind: RefereeEventKind) => void) | undefined;
  readonly onEndStoppage?: (() => void) | undefined;
  readonly onOpenAddedTime?: (() => void) | undefined;
  readonly onOpenPeriodControls?: (() => void) | undefined;
}

const EVENT_KINDS: readonly RefereeEventKind[] = ["GOAL", "FOUL", "CARD", "SUB"];

function Crest({ side }: { side: RefereeSide }) {
  return <TeamBadge name={side.name} src={side.badgeUrl} className="referee-room__crest" />;
}

export function RefereeRoomCard(props: RefereeRoomCardProps) {
  const {
    home,
    away,
    matchState,
    periodLabel,
    clockLabel,
    clockNote,
    refereeName,
    kickoffLabel,
    stoppage,
    timeline,
    pending = false,
    onKickoff,
    onStartSecondHalf,
    onRecordEvent,
    onEndStoppage,
    onOpenAddedTime,
    onOpenPeriodControls,
  } = props;

  return (
    <section className="referee-room" aria-label="Referee room">
      <header>
        <h2 className="referee-room__heading">Referee room</h2>
        <p className="referee-room__muted">{refereeName} · Fixture official</p>
      </header>

      <div className="referee-room__scoreboard" data-state={matchState}>
        <div className="referee-room__band">
          <span className="referee-room__period">{periodLabel}</span>
          <div className="referee-room__score-row">
            <Crest side={home} />
            <strong className="referee-room__score" aria-label="Score">
              {home.score ?? "–"} : {away.score ?? "–"}
            </strong>
            <Crest side={away} />
          </div>
        </div>
        <div className="referee-room__lower">
          <span className="referee-room__name">{home.name}</span>
          <span className="referee-room__clock">{clockLabel}</span>
          <span className="referee-room__name referee-room__name--away">{away.name}</span>
          <p className="referee-room__note">{clockNote}</p>
        </div>
      </div>

      {matchState === "READY" ? (
        <div className="referee-room__block">
          <p className="referee-room__muted">{kickoffLabel}</p>
          <button
            type="button"
            className="hooma-outline-control hooma-action hooma-outline-control--primary referee-room__primary"
            disabled={!onKickoff || pending}
            onClick={() => onKickoff?.()}
          >
            Kick off
          </button>
          <p className="referee-room__muted">Kick-off starts the official match clock.</p>
        </div>
      ) : null}

      {matchState === "HALF_TIME" ? (
        <div className="referee-room__block">
          <p className="referee-room__muted">Next period starts only on your command.</p>
          <button
            type="button"
            className="hooma-outline-control hooma-action hooma-outline-control--primary referee-room__primary"
            disabled={!onStartSecondHalf || pending}
            onClick={() => onStartSecondHalf?.()}
          >
            Start second half
          </button>
        </div>
      ) : null}

      {matchState === "LIVE" ? (
        <>
          {stoppage ? (
            <div className="referee-room__stoppage">
              <div className="referee-room__stoppage-head">
                <p className="referee-room__title">Stoppage stopwatch</p>
                <span className="referee-room__stopwatch">{stoppage.elapsedLabel}</span>
              </div>
              <p className="referee-room__muted">Match clock keeps running.</p>
              <button
                type="button"
                className="referee-room__action"
                disabled={!onEndStoppage || pending}
                onClick={() => onEndStoppage?.()}
              >
                End stoppage ›
              </button>
            </div>
          ) : null}

          <h3 className="referee-room__section">Record an event</h3>
          <div className="referee-room__events" role="group" aria-label="Record an event">
            {EVENT_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className="referee-room__event"
                data-kind={kind}
                disabled={!onRecordEvent || pending}
                onClick={() => onRecordEvent?.(kind)}
              >
                <RefereeEventIcon kind={kind} />
                {REFEREE_EVENT_LABEL[kind]}
              </button>
            ))}
          </div>

          {timeline.length > 0 ? (
            <ol className="referee-room__timeline" aria-label="Timeline, latest first">
              {timeline.map((item) => (
                <li key={item.id}>
                  <span className="referee-room__minute">{item.minute}</span>
                  <span className="referee-room__tile" data-kind={item.kind}>
                    <RefereeEventIcon kind={item.kind} size={16} />
                  </span>
                  <span className="referee-room__entry">
                    <strong>{item.label}</strong>
                    <span className="referee-room__muted">{item.detail}</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : null}

          <button
            type="button"
            className="hooma-outline-control hooma-action referee-room__row"
            disabled={!onOpenAddedTime}
            onClick={() => onOpenAddedTime?.()}
          >
            Added time <span aria-hidden="true">›</span>
          </button>
          <button
            type="button"
            className="hooma-outline-control hooma-action referee-room__row"
            disabled={!onOpenPeriodControls}
            onClick={() => onOpenPeriodControls?.()}
          >
            Period controls <span aria-hidden="true">›</span>
          </button>
        </>
      ) : null}
    </section>
  );
}
