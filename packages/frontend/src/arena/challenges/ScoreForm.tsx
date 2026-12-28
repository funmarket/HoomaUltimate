import { useState } from "react";
import {
  arenaIsTimed,
  arenaRules,
  arenaScoresAllowed,
  type ArenaChallenge,
} from "@hooma/contracts/arena";
import { PlayChoices } from "../../events/PlayChoices";
import { PlayStep } from "../../events/PlayStepFlow";
import { PlayNumber } from "../../events/PlayStepper";
import { shortName } from "../athlete-name";
import "../arena-form.css";
import { ArenaForm, type ArenaFormProps } from "./ArenaForm";
import { agreedText } from "./arena-challenge-text";
import { sidesOf } from "./challenge-stage";
import { useSendChallenge } from "./use-send-challenge";

type Typed = { readonly minutes: string; readonly value: string };
const blank: Typed = { minutes: "", value: "" };

/** One athlete writes both scores; the other one is asked whether they are right. */
export function ScoreForm({
  challenge,
  onClose,
  onDone,
}: ArenaFormProps & { readonly challenge: ArenaChallenge }) {
  const { ruleSet, viewerRole } = challenge;
  const { measure, counted } = arenaRules(ruleSet);
  const timed = arenaIsTimed(ruleSet);
  const { api, pending, error, setError, send } = useSendChallenge(
    onDone,
    "Unable to send this score",
  );
  const name = shortName(sidesOf(challenge).opponent);
  const [mine, setMine] = useState(blank);
  const [theirs, setTheirs] = useState(blank);
  const [winner, setWinner] = useState("");

  const score = (side: "mine" | "theirs", typed: Typed) =>
    measure === "WINNER"
      ? Number(winner === side)
      : Number(typed.minutes) * 60 + Number(typed.value);

  function submit() {
    const [own, other] = [score("mine", mine), score("theirs", theirs)];
    if (!arenaScoresAllowed(ruleSet, own, other))
      return setError(timed ? "Enter a time for each of you" : "Check these scores");
    void send(() =>
      api.report(
        challenge.id,
        viewerRole === "CHALLENGER"
          ? { challengerScore: own, challengedScore: other }
          : { challengerScore: other, challengedScore: own },
      ),
    );
  }

  const title = measure === "WINNER" ? "Who won?" : "How did it end?";
  return (
    <ArenaForm
      label="Result"
      publish="Send score"
      pending={pending}
      alert={error}
      describe={() => [agreedText(challenge)]}
      onClose={onClose}
      onSubmit={submit}
    >
      <PlayStep id="result" title={title}>
        {measure === "WINNER" ? (
          <PlayChoices
            legend={title}
            hideLegend
            name="winner"
            layout="fit"
            required
            value={winner}
            onChange={setWinner}
            options={[
              { value: "mine", label: "You" },
              { value: "theirs", label: name },
              { value: "tie", label: "Tie" },
            ]}
          />
        ) : (
          <>
            <ScoreField
              name="You"
              counted={counted}
              timed={timed}
              typed={mine}
              onType={setMine}
            />
            <ScoreField
              name={name}
              counted={counted}
              timed={timed}
              typed={theirs}
              onType={setTheirs}
            />
          </>
        )}
        <p className="play-hint">
          {name} has 24 hours to confirm. No photo and no video needed. With no answer there is no
          result.
        </p>
      </PlayStep>
    </ArenaForm>
  );
}

function ScoreField({
  name,
  counted,
  timed,
  typed,
  onType,
}: {
  readonly name: string;
  /** What the number counts, where that needs saying. */
  readonly counted: string | null;
  readonly timed: boolean;
  readonly typed: Typed;
  readonly onType: (typed: Typed) => void;
}) {
  const part = (key: keyof Typed, label: string, max: number) => (
    <div>
      <input
        className="play-input"
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        step={1}
        required
        aria-label={`${name}, ${label}`}
        value={typed[key]}
        onChange={(event) => onType({ ...typed, [key]: event.target.value })}
      />
      <small>{label}</small>
    </div>
  );
  return (
    <div className="play-field">
      <span>
        {name}
        {counted ? ` (${counted})` : ""}
      </span>
      {timed ? (
        <div className="arena-form__time">
          {part("minutes", "minutes", 1439)}
          {part("value", "seconds", 59)}
        </div>
      ) : (
        <PlayNumber
          label={name}
          min={0}
          max={10_000}
          required
          value={typed.value}
          onChange={(value) => onType({ ...typed, value })}
        />
      )}
    </div>
  );
}
