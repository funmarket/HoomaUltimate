import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  arenaRules,
  arenaScoresAllowed,
  type ArenaChallenge,
  type ArenaChallengeParticipant,
  type ArenaChallengeVisibility,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import { sportLabel } from "../../athletes/sports";
import { useHoomaFrontend } from "../../context";
import { PlayChoices } from "../../events/PlayChoices";
import { PlayFlowDialog } from "../../events/PlayFlowDialog";
import { PlayStep, PlayStepFlow } from "../../events/PlayStepFlow";
import { PlayNumber } from "../../events/PlayStepper";
import { localDateTime, PlayWhenField } from "../../events/PlayWhenField";
import { HoomaApiError } from "../../http";
import { createArenaChallengeApi } from "./arena-challenge-api";
import { createArenaEnrollmentApi } from "../arena-enrollment-api";
import { agreedText, amountText, challengeName, challengeRule } from "./arena-challenge-text";
import "../arena-form.css";

export type ArenaFormStart =
  | {
      readonly kind: "CHALLENGE";
      readonly ruleSet: ArenaRuleSet;
      /** Filled in for a rematch. */
      readonly username?: string;
      /** From an athlete's card: who they are, and the challenges to choose from. */
      readonly name?: string;
      readonly offers?: readonly ArenaRuleSet[];
      readonly amount?: number | null;
    }
  /** Another time or place, or how it ended. */
  | { readonly kind: "COUNTER" | "RESULT"; readonly challenge: ArenaChallenge };

type FormProps = {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (challenge: ArenaChallenge) => void;
};

const TITLES = {
  CHALLENGE: "New challenge",
  COUNTER: "Suggest another time",
  RESULT: "Challenge result",
} as const;

const nameOf = (athlete: ArenaChallengeParticipant) => athlete.nickname || athlete.displayName;

/** The forms of a challenge, each on one screen: what you propose, another time, how it ended. */
export function ArenaForm({
  start,
  onOpen,
  ...props
}: FormProps & {
  readonly start: ArenaFormStart;
  /** Shows a challenge that is already waiting between the two. */
  readonly onOpen: (challenge: ArenaChallenge) => void;
}) {
  return (
    <PlayFlowDialog open={props.open} label={TITLES[start.kind]} onClose={props.onClose}>
      {start.kind === "CHALLENGE" ? (
        <ProposeForm start={start} onOpen={onOpen} {...props} />
      ) : start.kind === "COUNTER" ? (
        <CounterForm challenge={start.challenge} {...props} />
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
  async function send(
    operation: () => Promise<ArenaChallenge>,
    onRefused?: (reason: HoomaApiError) => void,
  ) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      onDone(await operation());
    } catch (reason) {
      setError(protectedError(reason, fallback));
      if (reason instanceof HoomaApiError) onRefused?.(reason);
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
  onOpen,
}: FormProps & {
  readonly onOpen: (challenge: ArenaChallenge) => void;
  readonly start: Extract<ArenaFormStart, { kind: "CHALLENGE" }>;
}) {
  const { offers } = start;
  const [ruleSet, setRuleSet] = useState(start.ruleSet);
  const [visibility, setVisibility] = useState<ArenaChallengeVisibility>("PRIVATE");
  const { amounts, unit, sport } = arenaRules(ruleSet);
  const { api, pending, error, setError, send } = useSend(onDone, "Unable to send this challenge");
  const [username, setUsername] = useState(start.username ?? "");
  const [amount, setAmount] = useState(String(start.amount ?? amounts[0] ?? ""));
  const [when, setWhen] = useState("later");
  const [opponents, setOpponents] = useState<readonly ArenaChallengeParticipant[]>([]);
  const { transport, protectedError } = useHoomaFrontend();
  // What the athlete can do about a refusal, without leaving what they typed.
  const [fix, setFix] = useState<"ADD_SPORT" | "ADDING" | "ADDED" | ArenaChallenge | null>(null);
  const fight = sport === "BOXING" || sport === "MMA";
  const chosen = username.trim().replace(/^@/, "");

  function chooseRuleSet(next: ArenaRuleSet) {
    setRuleSet(next);
    setAmount(String(arenaRules(next).amounts[0] ?? ""));
    setError("");
    setFix(null);
  }

  // People you already met in Arena are one tap away. Typing a username works without them.
  useEffect(() => {
    if (offers) return;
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
  }, [api, offers]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFix(null);
    const meeting = readMeeting(event.currentTarget);
    if (!meeting) {
      setError(PASSED);
      return;
    }
    void send(
      () =>
        api.create({
          username: chosen,
          ruleSet,
          amount: amounts.length ? Number(amount) : null,
          visibility,
          ...meeting,
        }),
      ({ code }) => {
        if (code === "ARENA_SPORT_MISSING") setFix("ADD_SPORT");
        else if (code === "ARENA_OPPONENT_UNAVAILABLE") void findWaiting();
      },
    );
  }

  /** The refusal itself never says why, so look in the athlete's own challenges. */
  async function findWaiting() {
    try {
      const { items } = await api.list(new AbortController().signal);
      const same = chosen.toLowerCase();
      const waiting = items.find(
        (item) =>
          item.status === "PENDING" &&
          item.sport === sport &&
          [item.challenger, item.challenged].some((one) => one.username.toLowerCase() === same),
      );
      if (waiting) setFix(waiting);
    } catch {
      /* The refusal stands without a shortcut. */
    }
  }

  async function addSport() {
    if (fix !== "ADD_SPORT") return;
    setFix("ADDING");
    try {
      const enrollment = createArenaEnrollmentApi(transport);
      const { nickname, sports } = await enrollment.mine(new AbortController().signal);
      if (!sports.includes(sport))
        await enrollment.save({ privateConsent: true, nickname, sports: [...sports, sport] });
      setError("");
      setFix("ADDED");
    } catch (reason) {
      setError(protectedError(reason, "Unable to save your sports"));
      setFix("ADD_SPORT");
    }
  }

  return (
    <form className="arena-form" onSubmit={submit}>
      <PlayStepFlow
        overlay={open}
        onExit={onClose}
        alert={
          error ? (
            <>
              {error}
              {fix === "ADD_SPORT" || fix === "ADDING" ? (
                <>
                  <button
                    type="button"
                    className="arena-form__fix"
                    disabled={fix === "ADDING"}
                    onClick={() => void addSport()}
                  >
                    {fix === "ADDING" ? "Adding…" : `Add ${sportLabel(sport)} to my sports`}
                  </button>
                  <small>
                    HOOMA keeps your sports privately. Athletes in a challenge with you see that you
                    both do it.
                  </small>
                </>
              ) : fix && typeof fix === "object" ? (
                <button type="button" className="arena-form__fix" onClick={() => onOpen(fix)}>
                  Open the waiting challenge
                </button>
              ) : null}
            </>
          ) : null
        }
        summary={
          fix === "ADDED" ? (
            <p className="play-steps__notice" role="status">
              {sportLabel(sport)} is in your sports now. Send your challenge.
            </p>
          ) : (
            <p className="play-summary">{challengeRule(ruleSet)}</p>
          )
        }
        publish={{
          label: pending ? "Sending…" : "Send challenge",
          // Sent before the sport is saved, it would only be refused again.
          pending: pending || fix === "ADDING",
        }}
      >
        <PlayStep
          id="challenge"
          title={offers ? `Challenge ${start.name}` : challengeName(ruleSet)}
        >
          {offers ? (
            <PlayChoices
              legend="Which challenge?"
              name="ruleSet"
              layout="pills"
              value={ruleSet}
              onChange={(value) => chooseRuleSet(value as ArenaRuleSet)}
              options={offers.map((value) => ({ value, label: challengeName(value) }))}
            />
          ) : (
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
          )}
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
          {when === "now" ? <MeetingFields fight={fight} /> : null}
          <PlayChoices
            legend="Who can see it?"
            name="visibility"
            layout="switch"
            value={visibility}
            onChange={(value) => setVisibility(value as ArenaChallengeVisibility)}
            options={[
              { value: "PRIVATE", label: "Only us" },
              { value: "PUBLIC", label: "Everyone" },
            ]}
          >
            {visibility === "PUBLIC" ? (
              <p className="play-hint">
                Everyone sees the two of you and the result. Never the time or place.
              </p>
            ) : null}
          </PlayChoices>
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

const PASSED = "Pick a time that has not passed";
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** When and where, as typed. Null when that time has passed. */
function readMeeting(form: HTMLFormElement) {
  const data = new FormData(form);
  const startsAt = String(data.get("startsAt") ?? "");
  if (startsAt && Date.parse(startsAt) <= Date.now()) return null;
  return {
    startsAt: startsAt ? new Date(startsAt).toISOString() : null,
    place: String(data.get("place") ?? "").trim() || null,
  };
}

function MeetingFields({
  fight,
  startsAt = null,
  place = null,
}: {
  readonly fight: boolean;
  readonly startsAt?: string | null;
  readonly place?: string | null;
}) {
  return (
    <>
      <PlayWhenField
        kickoffOnly
        defaultStart={startsAt ? localDateTime(new Date(startsAt)) : ""}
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
          defaultValue={place ?? ""}
          placeholder={fight ? "Which gym" : "Where you meet"}
        />
      </label>
    </>
  );
}

/** The invited athlete keeps the challenge and proposes when and where instead. */
function CounterForm({
  challenge,
  open,
  onClose,
  onDone,
}: FormProps & { readonly challenge: ArenaChallenge }) {
  const { api, pending, error, setError, send } = useSend(onDone, "Unable to send this suggestion");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const meeting = readMeeting(event.currentTarget);
    if (!meeting) {
      setError(PASSED);
      return;
    }
    void send(() => api.counter(challenge.id, meeting));
  }

  return (
    <form className="arena-form" onSubmit={submit}>
      <PlayStepFlow
        overlay={open}
        onExit={onClose}
        alert={error || null}
        summary={<p className="play-summary">{agreedText(challenge)}</p>}
        publish={{ label: pending ? "Sending…" : "Send suggestion", pending }}
      >
        <PlayStep id="meeting" title="When suits you?">
          <MeetingFields
            fight={challenge.sport === "BOXING" || challenge.sport === "MMA"}
            startsAt={challenge.startsAt}
            place={challenge.place}
          />
          <p className="play-hint">{nameOf(challenge.challenger)} then accepts or declines it.</p>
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
  const [photo, setPhoto] = useState<File | null>(null);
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
    if (!photo || photo.size > PHOTO_MAX_BYTES) {
      setError("Add a photo of at most 5 MB");
      return;
    }
    void send(() => api.submitResult(challenge.id, scores, photo));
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
          <label className="play-field">
            <span>Photo that shows the result</span>
            <input
              className="play-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            />
          </label>
          <p className="play-hint">
            It counts when their result matches. If they send nothing within 24 hours, yours counts.
            Only HOOMA admins see the photos.
          </p>
        </PlayStep>
      </PlayStepFlow>
    </form>
  );
}
