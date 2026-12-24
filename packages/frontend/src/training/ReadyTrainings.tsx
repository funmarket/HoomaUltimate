import { useHoomaTranslation } from "@hooma/ui";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { lazy, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PlayFlowBoundary } from "../events/PlayFlowOpening";
import type { TrainingStart } from "./TrainingFlow";
import { planLine, READY_TRAININGS } from "./training-plans";
import "./training-list.css";

const loadFlow = () => import("./TrainingFlow");
const TrainingFlow = lazy(() => loadFlow().then((module) => ({ default: module.TrainingFlow })));
const loadRun = () => import("./RunFlow");
const RunFlow = lazy(() => loadRun().then((module) => ({ default: module.RunFlow })));

/** Fetches the training screens early, so a training can still start after the signal is lost. */
export function useTrainingReady(): void {
  const { language } = useHoomaTranslation("play");
  useEffect(() => {
    void loadFlow().catch(() => undefined);
    void loadRun().catch(() => undefined);
    void prepareInterfaceOverlay("play", language).catch(() => undefined);
  }, [language]);
}

/** Holds a flow over the page it was started from; Back returns there with nothing lost. */
function useOverPage() {
  const [open, setOpen] = useState(false);
  // Counts openings, so choosing another training replaces the form that was left.
  const [opening, setOpening] = useState(0);
  const close = () => setOpen(false);
  return {
    open,
    opening,
    close,
    show: () => {
      setOpen(true);
      setOpening((value) => value + 1);
    },
    // Outside the page element, whose own field styles would otherwise reach into the form.
    over: (flow: ReactNode) =>
      createPortal(
        <PlayFlowBoundary open={open} onExit={close} overlay>
          {flow}
        </PlayFlowBoundary>,
        document.body,
      ),
  };
}

export function useTrainingFlow(userId: string | null, onSaved?: () => void) {
  const [start, setStart] = useState<TrainingStart | null>(null);
  const { open, opening, close, show, over } = useOverPage();
  return {
    begin: (next: TrainingStart) => {
      setStart(next);
      show();
    },
    flow:
      start && userId
        ? over(
            <TrainingFlow
              key={userId}
              userId={userId}
              start={start}
              opening={opening}
              open={open}
              onClose={close}
              {...(onSaved ? { onSaved } : {})}
            />,
          )
        : null,
  };
}

function useRunFlow(userId: string | null, onSaved?: () => void) {
  const { open, opening, close, show, over } = useOverPage();
  return {
    begin: show,
    flow:
      opening && userId
        ? over(
            <RunFlow
              key={userId}
              userId={userId}
              opening={opening}
              open={open}
              onClose={close}
              {...(onSaved ? { onSaved } : {})}
            />,
          )
        : null,
  };
}

/** Trainings that start with one tap. Nothing is requested until one is opened. */
export function ReadyTrainings({
  userId,
  signInHref,
  onSaved,
}: {
  readonly userId: string | null;
  readonly signInHref: string | null;
  /** Given on the training page itself, which then needs no link to itself. */
  readonly onSaved?: () => void;
}) {
  const { begin, flow } = useTrainingFlow(userId, onSaved);
  const run = useRunFlow(userId, onSaved);
  return (
    <section className="training-list" aria-labelledby="ready-trainings">
      <h2 id="ready-trainings">Train now</h2>
      <ul>
        {READY_TRAININGS.map((plan) => (
          <li key={plan.name}>
            <button
              type="button"
              className="training-row"
              disabled={!userId}
              onClick={() => begin({ plan })}
            >
              <span>
                <strong>{plan.name}</strong>
                <small>{planLine(plan)}</small>
              </span>
              <span className="training-row__go">Start</span>
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="training-row" disabled={!userId} onClick={run.begin}>
            <span>
              <strong>Run outdoors</strong>
              <small>Distance, pace and your route, or the First 5 km plan</small>
            </span>
            <span className="training-row__go">Start</span>
          </button>
        </li>
      </ul>
      <div className="training-list__more">
        {userId ? (
          <>
            <button
              type="button"
              className="hooma-touch-action"
              onClick={() => begin({ plan: null })}
            >
              Build your own
            </button>
            {onSaved ? null : (
              <a className="hooma-touch-action" href="/gamers/training">
                My training
              </a>
            )}
          </>
        ) : signInHref ? (
          <a className="hooma-touch-action hooma-touch-action--primary" href={signInHref}>
            Sign in to train
          </a>
        ) : null}
      </div>
      {flow}
      {run.flow}
    </section>
  );
}
