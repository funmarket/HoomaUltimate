import {
  TRAINING_LIMITS,
  trainingSetInputSchema,
  type TrainingExercise,
  type TrainingItem,
  type TrainingMode,
  type TrainingSet,
  type TrainingSetInput,
} from "@hooma/contracts/training";
import { useRef, useState, type FormEvent } from "react";
import { PlayChoices } from "../events/PlayChoices";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { PlayNumber, PlayStepper } from "../events/PlayStepper";
import { PlaySwitch } from "../events/PlaySwitch";
import { EXERCISES, MUSCLES, nextSwap } from "./exercises";
import { ExerciseFigure } from "./figure/ExerciseFigure";
import { readPreferences } from "./training-preferences";
import { autoName, DEFAULT_TARGET, itemName, newItem, planLine } from "./training-plans";

const RESTS = [0, 30, 45, 60, 90];
const UNIT = { REPS: "times", TIME: "seconds" } as const;

/** What is typed while filling the form: a number field can be empty for a moment. */
type Draft = Omit<TrainingItem, "target"> & { readonly target: string };
const toDraft = (item: TrainingItem): Draft => ({ ...item, target: String(item.target ?? "") });
const toItem = ({ target, ...item }: Draft): TrainingItem => ({
  ...item,
  target: item.mode === "STOPWATCH" ? null : Number(target),
});
const same = (a: Pick<Draft, "exercise" | "name">, b: Pick<Draft, "exercise" | "name">) =>
  a.exercise === b.exercise && a.name === b.name;

/** Build your own: which exercises, then how much. What it adds up to stays in view. */
export function TrainingSetForm({
  set,
  draft = null,
  open,
  onClose,
  onStart,
}: {
  readonly set: TrainingSet | null;
  /** What a new training begins with. */
  readonly draft?: TrainingSetInput | null;
  readonly open: boolean;
  readonly onClose: () => void;
  /** `keepAs` is the id to save it under, or null to only train it now. */
  readonly onStart: (plan: TrainingSetInput, keepAs: string | null) => void;
}) {
  const from = set ?? draft;
  const [{ person }] = useState(readPreferences);
  const [items, setItems] = useState<readonly Draft[]>(() => from?.items.map(toDraft) ?? []);
  const [own, setOwn] = useState<readonly string[]>(
    () => from?.items.flatMap(({ name }) => name ?? []) ?? [],
  );
  const [ownName, setOwnName] = useState("");
  const [rounds, setRounds] = useState(String(from?.rounds ?? 3));
  const [rest, setRest] = useState(String(from?.restSeconds ?? 45));
  const [name, setName] = useState(from?.name ?? "");
  const [error, setError] = useState("");
  const newId = useRef(set?.id ?? crypto.randomUUID());
  const full = items.length >= TRAINING_LIMITS.items;
  const picks = [
    ...(Object.keys(EXERCISES) as (keyof typeof EXERCISES)[]).map((exercise) => ({
      exercise: exercise as TrainingExercise,
      name: null as string | null,
      note: MUSCLES[EXERCISES[exercise].muscle] as string,
    })),
    ...own.map((label) => ({ exercise: "CUSTOM" as const, name: label, note: "Your own" })),
  ];
  const plan = {
    items: items.map(toItem),
    rounds: Number(rounds) || 1,
    restSeconds: Number(rest),
  };

  const toggle = (pick: Pick<Draft, "exercise" | "name">) =>
    setItems((current) =>
      current.some((item) => same(item, pick))
        ? current.filter((item) => !same(item, pick))
        : current.length < TRAINING_LIMITS.items
          ? [...current, toDraft(newItem(pick.exercise, pick.name))]
          : current,
    );
  const edit = (index: number, change: Partial<Draft>) =>
    setItems((current) =>
      current.map((item, position) => (position === index ? { ...item, ...change } : item)),
    );
  function move(index: number, by: 1 | -1) {
    setItems((current) => {
      const next = [...current];
      [next[index], next[index + by]] = [next[index + by]!, next[index]!];
      return next;
    });
  }
  function addOwn() {
    const label = ownName.trim();
    if (!label) return;
    if (!own.includes(label)) {
      setOwn((current) => [...current, label]);
      toggle({ exercise: "CUSTOM", name: label });
    }
    setOwnName("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = trainingSetInputSchema.safeParse({
      ...plan,
      name: name.trim() || autoName(plan.items),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check this training");
      return;
    }
    const keep = set !== null || new FormData(event.currentTarget).get("keep") !== null;
    onStart(parsed.data, keep ? newId.current : null);
  }

  return (
    <form className="training-form" onSubmit={submit}>
      <PlayStepFlow
        overlay={open}
        onExit={onClose}
        initialStep={from ? "amounts" : undefined}
        summaryOnEveryStep
        summary={items.length ? <p className="play-summary">{planLine(plan)}</p> : null}
        alert={error || null}
        publish={{ label: "Start training", pending: false }}
      >
        <PlayStep id="exercises" title="What are you training?">
          <div className="training-picks">
            {picks.map((pick) => {
              const order = items.findIndex((item) => same(item, pick));
              return (
                <button
                  key={pick.name ?? pick.exercise}
                  type="button"
                  aria-pressed={order >= 0}
                  disabled={full && order < 0}
                  onClick={() => toggle(pick)}
                >
                  <span>
                    {itemName(pick)}
                    <small>{pick.note}</small>
                  </span>
                  <b aria-hidden="true">{order >= 0 ? order + 1 : ""}</b>
                </button>
              );
            })}
          </div>
          <input
            className="play-hidden"
            tabIndex={-1}
            aria-hidden="true"
            required
            value={items.length || ""}
            onChange={() => undefined}
          />
          <div className="training-own">
            <input
              className="play-input"
              aria-label="Your own exercise"
              placeholder="Your own exercise"
              maxLength={TRAINING_LIMITS.nameLength}
              value={ownName}
              onChange={(event) => setOwnName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                addOwn();
              }}
            />
            <button
              type="button"
              className="play-option"
              disabled={full || !ownName.trim()}
              onClick={addOwn}
            >
              Add
            </button>
          </div>
          {full ? <p className="play-hint">That is the most one training holds.</p> : null}
        </PlayStep>
        <PlayStep id="amounts" title="How much?">
          <ul className="training-amounts">
            {items.map((item, index) => {
              const label = itemName(item);
              const swap = nextSwap(
                item.exercise,
                items.map(({ exercise }) => exercise),
              );
              return (
                <li key={item.name ?? item.exercise}>
                  <div>
                    <span className="training-amounts__figure">
                      <ExerciseFigure exercise={item.exercise} person={person} moving={false} />
                    </span>
                    <strong>{label}</strong>
                    {item.mode === "STOPWATCH" ? (
                      <span className="play-hint">Until you stop it</span>
                    ) : (
                      <>
                        <PlayNumber
                          label={`${label}, ${UNIT[item.mode]}`}
                          min={item.mode === "REPS" ? 1 : TRAINING_LIMITS.minSeconds}
                          max={
                            item.mode === "REPS" ? TRAINING_LIMITS.reps : TRAINING_LIMITS.maxSeconds
                          }
                          by={item.mode === "REPS" ? 1 : 5}
                          required
                          value={item.target}
                          onChange={(target) => edit(index, { target })}
                        />
                      </>
                    )}
                  </div>
                  <PlayChoices
                    legend={`How ${label} is measured`}
                    hideLegend
                    name={`mode-${index}`}
                    layout="joined"
                    value={item.mode}
                    onChange={(value) => {
                      const mode = value as TrainingMode;
                      edit(index, { mode, target: String(DEFAULT_TARGET[mode] ?? "") });
                    }}
                    options={[
                      { value: "REPS", label: "Count" },
                      { value: "TIME", label: "Seconds" },
                      { value: "STOPWATCH", label: "Stopwatch" },
                    ]}
                  />
                  <div className="training-amounts__actions">
                    <button
                      type="button"
                      aria-label={`Move ${label} up`}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${label} down`}
                      disabled={index === items.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      Down
                    </button>
                    {swap ? (
                      <button
                        type="button"
                        aria-label={`Swap ${label} for ${EXERCISES[swap].name}`}
                        onClick={() => edit(index, toDraft(newItem(swap)))}
                      >
                        Swap
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Remove ${label}`}
                      disabled={items.length === 1}
                      onClick={() => toggle(item)}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <PlayStepper
            label="Rounds"
            min={1}
            max={TRAINING_LIMITS.rounds}
            required
            value={rounds}
            onChange={setRounds}
          />
          <PlayChoices
            legend="Rest between rounds"
            name="rest"
            layout="pills"
            value={rest}
            onChange={setRest}
            options={RESTS.map((value) => ({
              value: String(value),
              label: value ? `${value} s` : "None",
            }))}
          />
          <label className="play-field">
            <span>
              Name <small>(optional)</small>
            </span>
            <input
              className="play-input"
              value={name}
              maxLength={TRAINING_LIMITS.nameLength}
              placeholder={autoName(plan.items)}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {set ? null : <PlaySwitch name="keep" label="Keep it for next time" defaultChecked />}
        </PlayStep>
      </PlayStepFlow>
    </form>
  );
}
