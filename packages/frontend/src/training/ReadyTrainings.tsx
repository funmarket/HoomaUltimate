import { useHoomaTranslation } from "@hooma/ui";
import { prepareInterfaceOverlay } from "@hooma/ui/i18n";
import { lazy, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { PlayFlowBoundary } from "../events/PlayFlowOpening";
import type { TrainingStart } from "./TrainingFlow";
import { ExerciseFigure } from "./figure/ExerciseFigure";
import { newThisWeek, routinePlan } from "./routines";
import { readPreferences } from "./training-preferences";
import { planLine } from "./training-plans";
import "./training-list.css";

const loadFlow = () => import("./TrainingFlow");
const TrainingFlow = lazy(() => loadFlow().then((module) => ({ default: module.TrainingFlow })));
const HomeTraining = lazy(() =>
  import("./HomeTraining").then((module) => ({ default: module.HomeTraining })),
);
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

/** What a guest sees of training at home: everything but the start. */
function useHomeLook(signInHref: string | null) {
  const { open, opening, close, show, over } = useOverPage();
  return {
    begin: show,
    flow: opening
      ? over(
          <PlayFlowDialog open={open} label="Training" onClose={close}>
            <HomeTraining open={open} signInHref={signInHref} onClose={close} />
          </PlayFlowDialog>,
        )
      : null,
  };
}

/** Where a training begins: at home, outdoors, or one of this week's. */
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
  const look = useHomeLook(signInHref);
  const { person, minutes, level } = readPreferences();
  const week = newThisWeek(new Date());
  return (
    <section className="training-list" aria-labelledby="ready-trainings">
      <h2 id="ready-trainings">Train now</h2>
      <ul>
        <li>
          <button
            type="button"
            className="training-row"
            onClick={() => (userId ? begin({ home: true }) : look.begin())}
          >
            <span>
              <strong>At home</strong>
              <small>No equipment. Choose what for and how long.</small>
            </span>
            <span className="training-row__figure">
              <ExerciseFigure exercise="LUNGES" person={person} moving={false} />
            </span>
            <span className="training-row__go">Open</span>
          </button>
        </li>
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
      <h3>New this week</h3>
      <ul>
        {week.map((routine) => {
          const plan = routinePlan(routine, minutes, level);
          return (
            <li key={routine.id}>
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
                <span className="training-row__figure">
                  <ExerciseFigure
                    exercise={plan.items[0]!.exercise}
                    person={person}
                    moving={false}
                  />
                </span>
                <span className="training-row__go">Start</span>
              </button>
            </li>
          );
        })}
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
      {look.flow}
    </section>
  );
}
