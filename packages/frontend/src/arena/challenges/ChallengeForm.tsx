import { useState } from "react";
import {
  ARENA_RULE_SET_IDS,
  arenaRules,
  type ArenaChallengeVisibility,
  type ArenaDecider,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import { PlayChoices } from "../../events/PlayChoices";
import { PlayStep } from "../../events/PlayStepFlow";
import { ArenaForm, type ArenaFormProps, type ArenaFormStart } from "./ArenaForm";
import { agreedText, amountText, challengeName } from "./arena-challenge-text";
import { JoinArenaFix, useJoinArena } from "./JoinArenaFix";
import { PlaceField, readMeeting, StartTimeField, TIME_PASSED } from "./meeting";
import { OpponentField } from "./OpponentField";
import { useSendChallenge } from "./use-send-challenge";

const firstAmount = (ruleSet: ArenaRuleSet | "") =>
  String((ruleSet && arenaRules(ruleSet).amounts[0]) || "");

/** Who, what, who decides, and when: one question on each screen. */
export function ChallengeForm({
  start,
  onClose,
  onDone,
}: ArenaFormProps & { readonly start: Extract<ArenaFormStart, { kind: "CHALLENGE" }> }) {
  const { opponent, offers = ARENA_RULE_SET_IDS } = start;
  const [username, setUsername] = useState(opponent?.username ?? "");
  const [ruleSet, setRuleSet] = useState<ArenaRuleSet | "">(start.ruleSet ?? "");
  const [amount, setAmount] = useState(String(start.amount ?? firstAmount(ruleSet)));
  const [decidedBy, setDecidedBy] = useState<ArenaDecider | "">("");
  const [visibility, setVisibility] = useState<ArenaChallengeVisibility>("PUBLIC");
  const [step, setStep] = useState("");
  const { api, pending, error, setError, send } = useSendChallenge(
    onDone,
    "Unable to send this challenge",
  );
  const { fix, setFix, join } = useJoinArena(setError);
  const live = decidedBy === "CROWD";
  const { amounts, unit, sport } = ruleSet
    ? arenaRules(ruleSet)
    : { amounts: [], unit: null, sport: null };

  function submit(data: FormData) {
    const meeting = readMeeting(data);
    if (!meeting) return setError(TIME_PASSED);
    if (!ruleSet || !decidedBy) return;
    setFix(null);
    void send(
      () =>
        api.create({
          username: username.trim().replace(/^@/, ""),
          ruleSet,
          amount: amounts.length ? Number(amount) : null,
          decidedBy,
          visibility: live ? "PUBLIC" : visibility,
          startsAt: meeting.startsAt,
          place: live ? null : meeting.place,
        }),
      ({ code }) => {
        if (code === "ARENA_SPORT_MISSING") setFix("JOIN");
      },
    );
  }

  return (
    <ArenaForm
      label="New challenge"
      publish="Send challenge"
      // Sent before they have joined, it would only be refused again.
      pending={pending || fix === "JOINING"}
      onClose={onClose}
      onStepChange={setStep}
      onSubmit={submit}
      alert={
        error ? (
          <>
            {error}
            {fix === "JOIN" || fix === "JOINING" ? (
              <JoinArenaFix busy={fix === "JOINING"} onJoin={() => sport && void join(sport)} />
            ) : null}
          </>
        ) : null
      }
      summary={
        fix === "JOINED" ? (
          <p className="play-steps__notice" role="status">
            You are in Arena now. Send your challenge.
          </p>
        ) : undefined
      }
      describe={() => [
        ruleSet ? agreedText({ ruleSet, amount: amounts.length ? Number(amount) : null }) : "",
        live
          ? "Live, the crowd decides"
          : visibility === "PUBLIC"
            ? "Everyone can see it"
            : "Only you two see it",
      ]}
    >
      {opponent ? null : (
        <PlayStep id="opponent" title="Who do you want to beat?">
          <OpponentField api={api} value={username} onChange={setUsername} />
        </PlayStep>
      )}
      <PlayStep
        id="challenge"
        title={opponent ? `Challenge ${opponent.name}` : "What's the challenge?"}
      >
        <PlayChoices
          legend="What's the challenge?"
          hideLegend={!opponent}
          name="ruleSet"
          layout="pills"
          required
          value={ruleSet}
          onChange={(value) => {
            setRuleSet(value as ArenaRuleSet);
            setAmount(firstAmount(value as ArenaRuleSet));
            setError("");
            setFix(null);
          }}
          options={offers.map((value) => ({ value, label: challengeName(value) }))}
        />
        {ruleSet && amounts.length ? (
          <PlayChoices
            legend={unit === "ROUNDS" ? "How many rounds?" : "How far?"}
            name="amount"
            layout="fit"
            required
            value={amount}
            onChange={setAmount}
            options={amounts.map((value) => ({
              value: String(value),
              label: amountText(ruleSet, value),
            }))}
          />
        ) : null}
        {sport === "BOXING" || sport === "MMA" ? (
          <p className="play-hint">
            Fight only in a gym, with protection, and with a coach or referee in charge.
          </p>
        ) : null}
      </PlayStep>
      <PlayStep id="decider" title="Who decides?">
        <PlayChoices
          legend="Who decides?"
          hideLegend
          name="decidedBy"
          layout="fit"
          required
          value={decidedBy}
          onChange={(value) => setDecidedBy(value as ArenaDecider)}
          options={[
            { value: "CROWD", label: "The crowd, live" },
            { value: "ATHLETES", label: "You two" },
          ]}
        >
          {decidedBy ? (
            <p className="play-hint">
              {live
                ? "You both go live and everyone votes. The votes stay hidden until the end. Everyone can see it."
                : "Do it anywhere. Afterwards you both confirm the score. No photo needed."}
            </p>
          ) : null}
        </PlayChoices>
        {decidedBy === "ATHLETES" ? (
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
            <p className="play-hint">
              {visibility === "PUBLIC"
                ? "It goes on the fight card, and the result counts in Ranks."
                : "Nobody else sees it. It doesn't count in Ranks."}
            </p>
          </PlayChoices>
        ) : null}
      </PlayStep>
      <PlayStep id="when" title={live ? "When do you go live?" : "When and where?"}>
        <StartTimeField key={decidedBy} active={step === "when"} optional={!live} />
        {live ? (
          <p className="play-hint">
            Everyone sees the time and can come and watch. If one of you doesn't go live, the other
            wins.
          </p>
        ) : (
          <>
            <PlaceField />
            <p className="play-hint">
              Leave both empty to agree later. Only you two ever see the place.
            </p>
          </>
        )}
      </PlayStep>
    </ArenaForm>
  );
}
