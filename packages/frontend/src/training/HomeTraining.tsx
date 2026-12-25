import type { TrainingSetInput } from "@hooma/contracts/training";
import { HoomaBackButton } from "@hooma/ui/shell";
import { useState } from "react";
import { PlayChoices } from "../events/PlayChoices";
import { useFlowScreen } from "../events/use-flow-screen";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { ExerciseFigure } from "./figure/ExerciseFigure";
import { GOALS, LENGTHS, LEVELS, routinePlan, routinesFor } from "./routines";
import { keepPreferences, readPreferences, type TrainingPreferences } from "./training-preferences";
import { itemName, planLine } from "./training-plans";
import "../events/play-steps.css";
import "./home-training.css";

const LEVEL_NAME = { EASY: "Easy", MEDIUM: "Medium", HARD: "Hard" } as const;

/** Training at home without equipment: who, what for and how long, then the trainings that fit. */
export function HomeTraining({
  open,
  signInHref = null,
  onClose,
  onStart,
  onEdit,
}: {
  readonly open: boolean;
  /** Where a guest signs in; a guest can look, not train. */
  readonly signInHref?: string | null;
  readonly onClose: () => void;
  readonly onStart?: (plan: TrainingSetInput) => void;
  /** Opens a training to change it before it starts. */
  readonly onEdit?: (plan: TrainingSetInput) => void;
}) {
  const [choices, setChoices] = useState(readPreferences);
  const { person, goal, minutes, level } = choices;
  useDismissibleLayer(onClose, open);
  useFlowScreen(open);

  function choose(change: Partial<TrainingPreferences>) {
    const next = { ...choices, ...change };
    setChoices(next);
    keepPreferences(next);
  }

  return (
    <div className="play-steps home-training">
      <div className="play-steps__top">
        <HoomaBackButton label="Back" onClick={onClose} />
      </div>
      <div className="play-steps__body">
        <section className="play-step">
          <h1>Train at home</h1>
          <PlayChoices
            legend="Who shows it"
            hideLegend
            name="home-person"
            layout="joined"
            value={person}
            onChange={(value) => choose({ person: value as TrainingPreferences["person"] })}
            options={[
              { value: "WOMAN", label: "Women" },
              { value: "MAN", label: "Men" },
            ]}
          />
          <PlayChoices
            legend="What for"
            name="home-goal"
            layout="pills"
            value={goal}
            onChange={(value) => choose({ goal: value as TrainingPreferences["goal"] })}
            options={Object.entries(GOALS).map(([value, label]) => ({ value, label }))}
          />
          <PlayChoices
            legend="How long"
            name="home-length"
            layout="joined"
            value={String(minutes)}
            onChange={(value) =>
              choose({ minutes: Number(value) as TrainingPreferences["minutes"] })
            }
            options={LENGTHS.map((value) => ({ value: String(value), label: `${value} min` }))}
          />
          {goal === "STRETCH" ? null : (
            <PlayChoices
              legend="How hard"
              name="home-level"
              layout="joined"
              value={level}
              onChange={(value) => choose({ level: value as TrainingPreferences["level"] })}
              options={LEVELS.map((value) => ({ value, label: LEVEL_NAME[value] }))}
            />
          )}
          <ul className="home-routines" aria-label="Trainings">
            {routinesFor(goal, person).map((routine) => {
              const plan = routinePlan(routine, minutes, level);
              const about = (
                <>
                  <span className="home-routines__figures">
                    {plan.items.map(({ exercise }) => (
                      <ExerciseFigure
                        key={exercise}
                        exercise={exercise}
                        person={person}
                        moving={false}
                      />
                    ))}
                  </span>
                  <strong>{plan.name}</strong>
                  <span>{plan.items.map(itemName).join(", ")}</span>
                  <small>{planLine(plan)}</small>
                </>
              );
              return (
                <li key={routine.id}>
                  {onStart && onEdit ? (
                    <>
                      <button
                        type="button"
                        className="home-routines__about"
                        onClick={() => onEdit(plan)}
                      >
                        {about}
                        <span className="play-hidden">Change it</span>
                      </button>
                      <button
                        type="button"
                        className="home-routines__start"
                        aria-label={`Start ${plan.name}`}
                        onClick={() => onStart(plan)}
                      >
                        Start
                      </button>
                    </>
                  ) : (
                    <div className="home-routines__about">{about}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="play-hint">
            {onStart ? "Tap a training to change it. " : ""}Stop if something hurts.
          </p>
        </section>
      </div>
      {!onStart && signInHref ? (
        <div className="play-steps__foot">
          <a className="play-steps__action home-training__sign-in" href={signInHref}>
            Sign in to train
          </a>
        </div>
      ) : null}
    </div>
  );
}
