import type { TrainingExercise } from "@hooma/contracts/training";
import { useEffect, useState } from "react";
import type { TrainingPerson } from "../routines";
import { isStanding, posesOf } from "./poses";
import "./exercise-figure.css";

const STEP_MS = 1_100;
/** The 8-count and burpees are done in one go. */
const QUICK_STEP_MS = 600;

const calm = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** A person doing the exercise. The name beside it says the same in words, so it stays silent. */
export function ExerciseFigure({
  exercise,
  person,
  moving,
}: {
  readonly exercise: TrainingExercise;
  readonly person: TrainingPerson;
  /** Shows the whole movement; otherwise its clearest moment, standing still. */
  readonly moving: boolean;
}) {
  const poses = posesOf(exercise, person);
  const [still] = useState(calm);
  const [step, setStep] = useState(0);
  const [missing, setMissing] = useState("");
  const plays = moving && !still && poses.length > 1;

  useEffect(() => {
    setStep(0);
    if (!plays) return;
    const timer = setInterval(
      () => {
        if (!document.hidden) setStep((current) => current + 1);
      },
      poses.length > 2 ? QUICK_STEP_MS : STEP_MS,
    );
    return () => clearInterval(timer);
  }, [exercise, person, plays]);

  const key = `${person} ${exercise}`;
  if (!poses.length || missing === key) return null;
  const clearest = poses[Math.min(1, poses.length - 1)]!;
  const side = moving && still && poses.length > 1;
  const shown = plays ? poses[step % poses.length]! : clearest;
  const files = plays ? [...new Set(poses)] : side ? [poses[0]!, clearest] : [clearest];
  return (
    <span
      className="exercise-figure"
      data-standing={isStanding(poses)}
      data-side={side}
      aria-hidden="true"
    >
      {files.map((file) => (
        <img
          key={file}
          src={file}
          alt=""
          draggable={false}
          data-shown={side || file === shown}
          onError={() => setMissing(key)}
        />
      ))}
    </span>
  );
}
