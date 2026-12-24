import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  arenaRules,
  arenaScoresAllowed,
  type ArenaChallenge,
  type ArenaChallengeParticipant,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import { sportLabel } from "../athletes/sports";
import { useHoomaFrontend } from "../context";
import { PlayChoices } from "../events/PlayChoices";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { PlayNumber } from "../events/PlayStepper";
import { PlayWhenField } from "../events/PlayWhenField";
import { createArenaChallengeApi } from "./arena-challenge-api";
import { agreedText, amountText, challengeName, challengeRule } from "./arena-challenge-text";
import "./arena-form.css";

export type ArenaFormStart =
  | {
      readonly kind: "CHALLENGE";
      readonly ruleSet: ArenaRuleSet;
      /** Filled in for a rematch. */
      readonly username?: string;
      readonly amount?: number | null;
    }
  | { readonly kind: "RESULT"; readonly challenge: ArenaChallenge };

type FormProps = {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (challenge: ArenaChallenge) => void;
};

const nameOf = (athlete: ArenaChallengeParticipant) => athlete.nickname || athlete.displayName;

/** The two forms of a challenge, each on one screen: what you propose, and how it ended. */
export function ArenaForm({ start, ...props }: FormProps & { readonly start: ArenaFormStart }) {
  return (
    <PlayFlowDialog
      open={props.open}
      label={start.kind === "CHALLENGE" ? "New challenge" : "Challenge result"}
      onClose={props.onClose}
    >
      {start.kind === "CHALLENGE" ? (
        <ProposeForm start={start} {...props} />
      ) : (
        <ResultForm challenge={start.challenge} {...props} />
      )}
    </PlayFlowDialog>
  );
}

function useSend(onDone: FormProps["onDone"], fallback: string) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaChallengeApi(transport), [transport]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function send(operation: () => Promise<ArenaChallenge>) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      onDone(await operation());
    } catch (reason) {
      setError(protectedError(reason, fallback));
    } finally {
      setPending(false);
    }
  }
  return { api, pending, error, setError, send };
}

function ProposeForm({
  start,
  open,
  onClose,
  onDone,
}: FormProps & { readonly start: Extract<ArenaFormStart, { kind: "CHALLENGE" }> }) {
  const { ruleSet } = start;
  const { amounts, unit, sport } = arenaRules(ruleSet);
  const { api, pending, error, setError, send } = useSend(onDone, "Unable to send this challenge");
  const [username, setUsername] = useState(start.username ?? "");
  const [amount, setAmount] = useState(String(start.amount ?? amounts[0] ?? ""));
  const [when, setWhen] = useState("later");
  const [opponents, setOpponents] = useState<readonly ArenaChallengeParticipant[]>([]);
  const fight = sport === "BOXING" || sport === "MMA";
  const chosen = username.trim().replace(/^@/, "");

  // People you already met in Arena are one tap away. Typing a username works without them.
  useEffect(() => {
    const abort = new AbortController();
    void api.list(abort.signal).then(
      ({ items }) => {
        // A reply cut off by closing the form has no items.
        if (abort.signal.aborted) return;
        const met = items.map((item) =>
          item.viewerRole === "CHALLENGER" ? item.challenged : item.challenger,
        );
        setOpponents([...new Map(met.map((one) => [one.username, one])).values()].slice(0, 6));
      },
      () => undefined,
    );
    return () => abort.abort();
  }, [api]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const startsAt = String(data.get("startsAt") ?? "");
    if (startsAt && Date.parse(startsAt) <= Date.now()) {
      setError("Pick a time that has not passed");
      return;
    }
    void send(() =>
      api.create({
        username: chosen,
        ruleSet,
        amount: amounts.length ? Number(amount) : null,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        place: String(data.get("place") ?? "").trim() || null,
      }),
    );
  }

  return (
    <form className="arena-form" onSubmit={submit}>
      <PlayStepFlow
        overlay={open}
        onExit={onClose}
        alert={error || null}
        summary={<p className="play-summary">{challengeRule(ruleSet)}</p>}
        publish={{ label: pending ? "Sending…" : "Send challenge", pending }}
      >
        <PlayStep id="challenge" title={challengeName(ruleSet)}>
          <div className="play-field">
            <label htmlFor="arena-opponent">Who do you challenge?</label>
            {opponents.length ? (
              <div className="play-options play-options--rail arena-form__opponents">
                {opponents.map((one) => (
                  <button
                    key={one.username}
                    type="button"
                    className="play-option"
                    aria-pressed={chosen === one.username}
                    onClick={() => setUsername(one.username)}
                  >
                    {nameOf(one)}
                  </button>
                ))}
              </div>
            ) : null}
            <input
              id="arena-opponent"
              className="play-input"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={33}
              required
              placeholder="Their HOOMA username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>
          {amounts.length ? (
            <PlayChoices
              legend={unit === "ROUNDS" ? "How many rounds?" : "How far?"}
              name="amount"
              layout="pills"
              required
              value={amount}
              onChange={setAmount}
              options={amounts.map((value) => ({
                value: String(value),
                label: amountText(ruleSet, value),
              }))}
            />
          ) : null}
          <PlayChoices
            legend="When and where?"
            name="when"
            layout="switch"
            value={when}
            onChange={setWhen}
            options={[
              { value: "later", label: "Agree later" },
              { value: "now", label: "Pick now" },
            ]}
          />
          {when === "now" ? (
            <>
              <PlayWhenField
                kickoffOnly
                defaultStart=""
                defaultEnd=""
                legends={{ day: "Day", time: "Time" }}
              />
              <label className="play-field">
                <span>
                  Place <small>(optional)</small>
                </span>
                <input
                  className="play-input"
                  name="place"
                  autoComplete="off"
                  maxLength={120}
                  placeholder={fight ? "Which gym" : "Where you meet"}
                />
              </label>
            </>
          ) : null}
          {fight ? (
            <p className="play-hint">
              Fight only in a gym, with protection, and with a coach or referee in charge.
            </p>
          ) : null}
          <p className="play-hint">
            They see all of this before they accept. You both need {sportLabel(sport)} in your Arena
            sports.
          </p>
        </PlayStep>
      </PlayStepFlow>
    </form>
  );
}

type Side = "challenger" | "challenged";
type Typed = Record<Side, { readonly minutes: string; readonly value: string }>;
const blank = { minutes: "", value: "" };

function ResultForm({
  challenge,
  open,
  onClose,
  onDone,
}: FormProps & { readonly challenge: ArenaChallenge }) {
  const { ruleSet } = challenge;
  const { measure } = arenaRules(ruleSet);
  const { api, pending, error, setError, send } = useSend(onDone, "Unable to save this result");
  const [typed, setTyped] = useState<Typed>({ challenger: blank, challenged: blank });
  const [winner, setWinner] = useState("");
  const edit = (side: Side, change: Partial<Typed[Side]>) =>
    setTyped((current) => ({ ...current, [side]: { ...current[side], ...change } }));
  const score = (side: Side) =>
    measure === "WINNER"
      ? Number(winner === side)
      : Number(typed[side].minutes) * 60 + Number(typed[side].value);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const scores = { challengerScore: score("challenger"), challengedScore: score("challenged") };
    if (!arenaScoresAllowed(ruleSet, scores.challengerScore, scores.challengedScore)) {
      setError(measure === "TIME" ? "Enter a time for each athlete" : "Check these results");
      return;
    }
    void send(() => api.submitResult(challenge.id, scores));
  }

  const field = (side: Side, key: "minutes" | "value", label: string, max: number) => (
    <input
      className="play-input"
      type="number"
      inputMode="numeric"
      min={0}
      max={max}
      step={1}
      required
      aria-label={`${nameOf(challenge[side])}, ${label}`}
      value={typed[side][key]}
      onChange={(event) => edit(side, { [key]: event.target.value })}
    />
  );

  return (
    <form className="arena-form" onSubmit={submit}>
      <PlayStepFlow
        overlay={open}
        onExit={onClose}
        alert={error || null}
        summary={<p className="play-summary">{agreedText(challenge)}</p>}
        publish={{ label: pending ? "Sending…" : "Send result", pending }}
      >
        <PlayStep id="result" title={measure === "WINNER" ? "Who won?" : "How did it end?"}>
          {measure === "WINNER" ? (
            <PlayChoices
              legend="Who won?"
              hideLegend
              name="winner"
              layout="levels"
              required
              value={winner}
              onChange={setWinner}
              options={[
                { value: "challenger", label: nameOf(challenge.challenger) },
                { value: "challenged", label: nameOf(challenge.challenged) },
                { value: "draw", label: "Draw" },
              ]}
            />
          ) : (
            (["challenger", "challenged"] as const).map((side) => (
              <div className="play-field" key={side}>
                <span>{nameOf(challenge[side])}</span>
                {measure === "REPS" ? (
                  <PlayNumber
                    label={`${nameOf(challenge[side])}, how many`}
                    min={0}
                    max={10_000}
                    required
                    value={typed[side].value}
                    onChange={(value) => edit(side, { value })}
                  />
                ) : (
                  <div className="arena-form__time">
                    <div>
                      {field(side, "minutes", "minutes", 1439)}
                      <small>minutes</small>
                    </div>
                    <div>
                      {field(side, "value", "seconds", 59)}
                      <small>seconds</small>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
          <p className="play-hint">It counts once the other athlete confirms it.</p>
        </PlayStep>
      </PlayStepFlow>
    </form>
  );
}
