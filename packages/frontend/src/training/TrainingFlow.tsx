import type { TrainingSet, TrainingSetInput } from "@hooma/contracts/training";
import { useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { createTrainingApi } from "./training-api";
import { finishRun, startRun, type TrainingRunState } from "./training-run";
import { keepRun, keepSave, readRun } from "./training-store";
import { HomeTraining } from "./HomeTraining";
import { TrainingFinish } from "./TrainingFinish";
import { TrainingResume } from "./TrainingResume";
import { TrainingRun } from "./TrainingRun";
import { TrainingSetForm } from "./TrainingSetForm";
import { useSendWaiting } from "./use-send-waiting";
import "./training.css";

export type TrainingStart =
  /** Starts at once; without a plan the athlete builds one. */
  | { readonly plan: TrainingSetInput | null; readonly set?: undefined; readonly home?: undefined }
  /** A saved training to change. */
  | { readonly plan?: undefined; readonly set: TrainingSet; readonly home?: undefined }
  /** Choosing one of HOOMA's trainings at home. */
  | { readonly plan?: undefined; readonly set?: undefined; readonly home: true };

const newRun = (plan: TrainingSetInput) => startRun(plan, crypto.randomUUID(), Date.now());

/** One training from start to saved, over the page that opened it. */
export function TrainingFlow({
  userId,
  start,
  opening,
  open,
  onClose,
  onSaved,
}: {
  readonly userId: string;
  readonly start: TrainingStart;
  /** Changes every time a training is opened. */
  readonly opening: number;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onSaved?: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTrainingApi(transport), [transport]);
  const sendWaiting = useSendWaiting(userId, api);
  const [run, setRun] = useState<TrainingRunState | null>(null);
  // A training that was already under way is offered back before anything else starts.
  const [found, setFound] = useState(false);
  /** A home training being changed before it starts. */
  const [draft, setDraft] = useState<TrainingSetInput | null>(null);
  const [seen, setSeen] = useState(0);
  if (seen !== opening) {
    const kept = readRun(userId);
    setSeen(opening);
    setDraft(null);
    setFound(kept !== null && kept.endedAt === null);
    setRun(kept ?? (start.plan ? newRun(start.plan) : null));
  }

  useEffect(() => {
    if (run) keepRun(userId, run);
  }, [run, userId]);
  useEffect(() => {
    const send = () => void sendWaiting();
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [sendWaiting]);

  function drop() {
    keepRun(userId, null);
    setFound(false);
    setRun(null);
  }
  function build(plan: TrainingSetInput, keepAs: string | null) {
    if (keepAs) {
      keepSave(userId, { kind: "SET", id: keepAs, body: plan });
      void sendWaiting().then(onSaved);
    }
    setRun(newRun(plan));
  }

  return (
    <PlayFlowDialog open={open} label="Training" onClose={onClose}>
      {run && found ? (
        <TrainingResume
          name={run.plan.name}
          startedAt={run.startedAt}
          open={open}
          onClose={onClose}
          onCarryOn={() => setFound(false)}
          onFinish={() => {
            setFound(false);
            setRun(finishRun(run, run.lastAt));
          }}
          onDrop={() => {
            drop();
            if (start.plan) setRun(newRun(start.plan));
          }}
        />
      ) : run?.endedAt != null ? (
        <TrainingFinish
          run={run}
          userId={userId}
          api={api}
          sendWaiting={sendWaiting}
          open={open}
          onSaved={() => {
            keepRun(userId, null);
            onSaved?.();
          }}
          onClose={onClose}
          onDone={() => {
            drop();
            onClose();
          }}
        />
      ) : run ? (
        <TrainingRun run={run} open={open} onChange={setRun} onClose={onClose} />
      ) : start.home && !draft ? (
        <HomeTraining
          open={open}
          onClose={onClose}
          onStart={(plan) => setRun(newRun(plan))}
          onEdit={setDraft}
        />
      ) : (
        <TrainingSetForm
          key={opening}
          set={start.set ?? null}
          draft={draft}
          open={open}
          onClose={draft ? () => setDraft(null) : onClose}
          onStart={build}
        />
      )}
    </PlayFlowDialog>
  );
}
