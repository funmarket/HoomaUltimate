import { useEffect, useRef, useState } from "react";
import { useFlowScreen } from "../events/use-flow-screen";
import { LiveTrackMap } from "../maps/LiveTrackMap";
import { TrackDrawing } from "../maps/TrackDrawing";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { FIRST_5K, legAt } from "./run-plan";
import { carryOnRun, pauseOutdoorRun, runSecondsAt, stopRun, type OutdoorRun } from "./run-session";
import { clockText, kilometres, paceText } from "./run-text";
import { paceSeconds } from "./run-track";
import { elapsedMs } from "./training-clock";
import { seconds } from "./training-plans";
import { useScreenAwake, useTone } from "./use-run-device";
import { useRunFollowing } from "./use-run-following";

const LEG_NAME = { RUN: "Run", WALK: "Walk" } as const;
const SIGNAL = {
  SEARCHING: "Looking for GPS",
  ON: "GPS on",
  OFF: "No location",
} as const;
const HOLD_MS = 1_000;

/** While running: the map with the numbers under it, or only large numbers. */
export function RunScreen({
  run,
  open,
  onChange,
  onClose,
}: {
  readonly run: OutdoorRun;
  readonly open: boolean;
  readonly onChange: (change: (run: OutdoorRun) => OutdoorRun) => void;
  readonly onClose: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  const [locked, setLocked] = useState(false);
  const [map, setMap] = useState(true);
  const [follow, setFollow] = useState(true);
  const running = run.clock.since !== null;
  const tone = useTone();
  const { signal, here } = useRunFollowing(open && running, onChange);
  useScreenAwake(open);
  useFlowScreen(open);
  // Leaving stops the positions, so it also stops the time.
  useDismissibleLayer(() => {
    if (locked) return;
    onChange((current) => pauseOutdoorRun(current, Date.now()));
    onClose();
  }, open);

  useEffect(() => {
    if (!open || !running) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [open, running]);

  const time = Math.max(now, run.clock.since ?? 0);
  const { planned, track } = run;
  const part = planned ? legAt(planned.week, elapsedMs(run.clock, time)) : null;
  const legs = planned ? FIRST_5K[planned.week - 1]! : [];
  const following = part ? legs[part.index + 1] : undefined;
  const place = planned ? (part?.index ?? legs.length) : 0;
  const before = useRef(place);
  useEffect(() => {
    if (place === before.current) return;
    before.current = place;
    tone.play();
    navigator.vibrate?.(200);
  }, [place]);

  const total = clockText(runSecondsAt(run, time));
  const pace = running && signal === "ON" ? paceSeconds(track) : null;
  const name = part ? LEG_NAME[part.leg.kind] : planned ? "Plan done" : "Time";
  const drawing = <TrackDrawing label="Your route" segments={track.segments} />;

  return (
    <div
      className={`play-steps training-run run-screen${part?.leg.kind === "WALK" ? " training-run--rest" : ""}`}
    >
      <div className="training-run__top">
        <button type="button" disabled={locked} onClick={() => setMap(!map)}>
          {map ? "Big numbers" : "Show map"}
        </button>
        <span role="status">{running ? SIGNAL[signal] : "Paused"}</span>
      </div>
      {signal === "OFF" && running ? (
        <p className="run-screen__note">
          Location is off. The time still counts, the distance does not.
        </p>
      ) : null}
      {map ? (
        <div className="run-screen__map">
          {planned ? (
            <p className="run-screen__leg">
              <strong role="status">{name}</strong>
              {part ? <strong>{clockText(part.remainingSeconds)}</strong> : null}
              {following ? (
                <span>
                  Next: {LEG_NAME[following.kind]} {seconds(following.seconds)}
                </span>
              ) : null}
            </p>
          ) : null}
          <LiveTrackMap
            label="Map of your run"
            segments={track.segments}
            current={here ? { coordinates: here, accuracyMeters: here.accuracyMeters } : undefined}
            follow={follow}
            onFollowChange={setFollow}
            waiting={
              signal === "OFF" ? "No location, so no map." : "The map opens at your first position."
            }
            failureFallback={drawing}
          />
          {follow ? null : (
            <button
              type="button"
              className="hooma-touch-action"
              disabled={locked}
              onClick={() => setFollow(true)}
            >
              Back to me
            </button>
          )}
        </div>
      ) : (
        <div className="run-screen__main">
          <p className="training-run__name" role={planned ? "status" : undefined}>
            {name}
          </p>
          <p className="training-run__number" data-long={!part && total.length > 5}>
            {part ? clockText(part.remainingSeconds) : total}
          </p>
          {following ? (
            <p>
              Next: {LEG_NAME[following.kind]} {seconds(following.seconds)}
            </p>
          ) : null}
        </div>
      )}
      <dl className="run-screen__numbers">
        {planned || map ? (
          <div>
            <dt>Time</dt>
            <dd>{total}</dd>
          </div>
        ) : null}
        <div>
          <dt>Distance</dt>
          <dd>{kilometres(track.distanceMeters)}</dd>
        </div>
        <div>
          <dt>Pace</dt>
          <dd>{paceText(pace)}</dd>
        </div>
      </dl>
      <div className="training-run__foot">
        {locked ? (
          <HoldToUnlock onUnlock={() => setLocked(false)} />
        ) : running ? (
          <>
            <button type="button" onClick={() => setLocked(true)}>
              Lock
            </button>
            <button
              type="button"
              className="training-run__go"
              onClick={() => {
                tone.unlock();
                onChange((current) => pauseOutdoorRun(current, Date.now()));
              }}
            >
              Pause
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onChange((current) => stopRun(current, current.lastAt))}
            >
              Finish
            </button>
            <button
              type="button"
              className="training-run__go"
              onClick={() => {
                tone.unlock();
                onChange((current) => carryOnRun(current, Date.now()));
              }}
            >
              Carry on
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** A pocket or a wet sleeve does not hold still for a second. */
function HoldToUnlock({ onUnlock }: { readonly onUnlock: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  const release = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className="run-screen__hold"
      data-holding={holding}
      onPointerDown={() => {
        clearTimeout(timer.current);
        setHolding(true);
        timer.current = setTimeout(onUnlock, HOLD_MS);
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onContextMenu={(event) => event.preventDefault()}
      // A keyboard or a screen reader presses without a pointer.
      onClick={(event) => {
        if (event.detail === 0) onUnlock();
      }}
    >
      Hold to unlock
    </button>
  );
}
