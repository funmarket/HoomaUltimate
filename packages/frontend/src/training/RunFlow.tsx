import { useEffect, useMemo, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { createTrainingApi } from "./training-api";
import {
  carryOnRun,
  leftBehind,
  nextRun,
  plannedPartDone,
  runName,
  startOutdoorRun,
  stopRun,
  type OutdoorRun,
} from "./run-session";
import {
  keepNextPlanned,
  keepOutdoorRun,
  keepRoute,
  nextPlanned,
  readOutdoorRun,
} from "./run-store";
import { RunScreen } from "./RunScreen";
import { RunStart } from "./RunStart";
import { RunSummary } from "./RunSummary";
import { TrainingResume } from "./TrainingResume";
import { useSendWaiting } from "./use-send-waiting";
import "./training.css";
import "./run.css";

const KEEP_EVERY_MS = 10_000;

/** One outdoor run from start to saved, over the page that opened it. */
export function RunFlow({
  userId,
  opening,
  open,
  onClose,
  onSaved,
}: {
  readonly userId: string;
  /** Changes every time it is opened. */
  readonly opening: number;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onSaved?: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTrainingApi(transport), [transport]);
  const sendWaiting = useSendWaiting(userId, api);
  const [run, setRun] = useState<OutdoorRun | null>(null);
  const [found, setFound] = useState(false);
  const [seen, setSeen] = useState(0);
  if (seen !== opening) {
    const kept = readOutdoorRun(userId);
    setSeen(opening);
    setFound(kept !== null && kept.endedAt === null);
    setRun(kept && leftBehind(kept));
  }

  const latest = useRef(run);
  latest.current = run;
  const moving = run !== null && run.endedAt === null && run.clock.since !== null;
  const key = run?.key;
  // Kept at every start, pause and end, and now and then between: not at every position.
  useEffect(() => {
    if (latest.current) keepOutdoorRun(userId, latest.current);
    if (!moving) return;
    const keep = () => {
      if (latest.current) keepOutdoorRun(userId, { ...latest.current, lastAt: Date.now() });
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") keep();
    };
    const timer = setInterval(keep, KEEP_EVERY_MS);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [userId, key, moving, run?.endedAt]);

  function drop() {
    keepOutdoorRun(userId, null);
    setFound(false);
    setRun(null);
  }

  return (
    <PlayFlowDialog open={open} label="Run outdoors" onClose={onClose}>
      {run && found ? (
        <TrainingResume
          name={runName(run)}
          startedAt={run.startedAt}
          open={open}
          onClose={onClose}
          onCarryOn={() => {
            setFound(false);
            setRun(carryOnRun(run, Date.now()));
          }}
          onFinish={() => {
            setFound(false);
            setRun(stopRun(run, run.lastAt));
          }}
          onDrop={drop}
        />
      ) : run?.endedAt != null ? (
        <RunSummary
          run={run}
          userId={userId}
          api={api}
          sendWaiting={sendWaiting}
          open={open}
          onSaved={() => {
            keepRoute(userId, new Date(run.startedAt).toISOString(), run.track.segments);
            if (run.planned && plannedPartDone(run)) keepNextPlanned(userId, nextRun(run.planned));
            keepOutdoorRun(userId, null);
            onSaved?.();
          }}
          onClose={onClose}
          onDone={() => {
            drop();
            onClose();
          }}
        />
      ) : run ? (
        <RunScreen
          run={run}
          open={open}
          onChange={(change) => setRun((current) => current && change(current))}
          onClose={onClose}
        />
      ) : (
        <RunStart
          key={opening}
          next={nextPlanned(userId)}
          open={open}
          onClose={onClose}
          onStart={(planned) => setRun(startOutdoorRun(planned, crypto.randomUUID(), Date.now()))}
        />
      )}
    </PlayFlowDialog>
  );
}
