import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useMemo, useState } from "react";
import {
  arenaRules,
  ARENA_RULE_MAX,
  ARENA_TITLE_MAX,
  type ArenaChallengeVisibility,
  type ArenaDecider,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import type { ArenaOpenChallenge } from "@hooma/contracts/arena-open";
import { useHoomaFrontend } from "../../context";
import { PlayChoices } from "../../events/PlayChoices";
import { PlayStep } from "../../events/PlayStepFlow";
import { createArenaOpenApi } from "../arena-open-api";
import "../arena-parts.css";
import { ArenaForm, type ArenaFormProps, type ArenaFormStart } from "./ArenaForm";
import {
  agreedText,
  amountText,
  challengeName,
  challengeRule,
  CHALLENGE_TYPES,
  OWN_WAYS_TO_WIN,
  VIDEO_GAMES,
  typeOf,
  type ChallengeType,
} from "./arena-challenge-text";
import { JoinArenaFix, useJoinArena } from "./JoinArenaFix";
import { Over16Check } from "../Over16Check";
import { PlaceField, readMeeting, StartTimeField, TIME_PASSED } from "./meeting";
import { useSendChallenge } from "./use-send-challenge";
import { ChallengeRules, RuleLines } from "./WrittenRules";

const rulesOf = (type: ChallengeType | "", way: ArenaRuleSet | "") => (type === "OWN" ? way : type);
const firstAmount = (ruleSet: ArenaRuleSet | "") =>
  String((ruleSet && arenaRules(ruleSet).amounts[0]) || "");

/** What, who decides, and when: one question on each screen. Who it is against is chosen first. */
export function ChallengeForm({
  start,
  onClose,
  onDone,
  onPosted,
}: ArenaFormProps & {
  readonly start: Extract<ArenaFormStart, { kind: "CHALLENGE" }>;
  readonly onPosted: (post: ArenaOpenChallenge) => void;
}) {
  const { t } = useHoomaTranslation("common");
  const opponent = "opponent" in start ? start.opponent : null;
  const audience = "audience" in start ? start.audience : null;
  const [type, setType] = useState<ChallengeType | "">(
    start.type ?? (start.way ? typeOf(start.way) : ""),
  );
  const [way, setWay] = useState<ArenaRuleSet | "">(
    start.way && arenaRules(start.way).own ? start.way : "",
  );
  const [title, setTitle] = useState(start.title ?? "");
  const [game, setGame] = useState(
    start.way && arenaRules(start.way).asksGame ? (start.title ?? "") : "",
  );
  // Null while one of HOOMA's four ways is used; the words once the athlete writes their own.
  const [winRule, setWinRule] = useState<string | null>(start.winRule ?? null);
  const [lines, setLines] = useState<readonly string[]>(start.rules ?? []);
  const [amount, setAmount] = useState(String(start.amount ?? firstAmount(rulesOf(type, way))));
  const [decidedBy, setDecidedBy] = useState<ArenaDecider | "">("");
  const [visibility, setVisibility] = useState<ArenaChallengeVisibility>("PUBLIC");
  const [step, setStep] = useState("");
  const { transport } = useHoomaFrontend();
  const openApi = useMemo(() => createArenaOpenApi(transport), [transport]);
  // What was sent decides what follows, so each way of sending says it.
  const { api, pending, error, setError, send } = useSendChallenge<() => void>(
    (follow) => follow(),
    "Unable to send this challenge",
  );
  const { fix, setFix, join } = useJoinArena(setError);
  const live = decidedBy === "CROWD";
  const anyone = audience === "EVERYONE";
  const own = type === "OWN";
  const ruleSet = rulesOf(type, way);
  const rules = ruleSet ? arenaRules(ruleSet) : null;
  const amounts = rules?.amounts ?? [];
  const sport = rules?.sport ?? null;
  const asksGame = rules?.asksGame ?? false;
  // What the athletes named: their own challenge, or the game they play.
  const named = own ? title.trim() : asksGame ? game.trim() : "";
  const against = opponent
    ? `Challenge ${opponent.name}`
    : anyone
      ? "Challenge anyone"
      : "Challenge a friend";
  const publish = anyone ? "Post challenge" : audience ? "Get the link" : "Send challenge";

  function choose(next: ChallengeType | "") {
    setType(next);
    setAmount(firstAmount(rulesOf(next, way)));
    setError("");
    setFix(null);
  }

  function submit(data: FormData) {
    const meeting = readMeeting(data);
    if (!meeting) return setError(TIME_PASSED);
    if (!ruleSet || !decidedBy) return;
    setFix(null);
    if (data.get("over16") !== "on") return setError("Certify that you are 16 or older");
    const terms = {
      over16: true as const,
      ruleSet,
      amount: amounts.length ? Number(amount) : null,
      title: own || asksGame ? named : null,
      winRule: own && winRule !== null ? winRule.trim() : null,
      rules: lines.map((line) => line.trim()).filter(Boolean),
      decidedBy,
      visibility: live || anyone ? ("PUBLIC" as const) : visibility,
      startsAt: meeting.startsAt,
      place: live ? null : meeting.place,
    };
    void send(
      async () => {
        if ("opponent" in start) {
          const sent = await api.create({ username: start.opponent.username, ...terms });
          return () => onDone(sent);
        }
        const posted = await openApi.post({ audience: start.audience, ...terms });
        return () => onPosted(posted);
      },
      ({ code }) => {
        if (code === "ARENA_SPORT_MISSING" || code === "ARENA_ENROLLMENT_REQUIRED") setFix("JOIN");
      },
    );
  }

  return (
    <ArenaForm
      label="New challenge"
      publish={publish}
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
              <JoinArenaFix
                certified
                busy={fix === "JOINING"}
                onJoin={() => sport && void join(sport)}
              />
            ) : null}
          </>
        ) : null
      }
      summary={
        fix === "JOINED" ? (
          <p className="play-steps__notice" role="status">
            You are in Arena now. {publish}.
          </p>
        ) : undefined
      }
      describe={() => [
        ruleSet
          ? agreedText({
              ruleSet,
              amount: amounts.length ? Number(amount) : null,
              title: named || null,
            })
          : "",
        live
          ? "Live, the crowd decides"
          : anyone || visibility === "PUBLIC"
            ? "Everyone can see it"
            : "Only you two see it",
      ]}
    >
      <PlayStep id="challenge" title={against}>
        {asksGame ? (
          <>
            <label className="play-field">
              <span>What game?</span>
              <input
                className="play-input"
                required
                maxLength={ARENA_TITLE_MAX}
                autoComplete="off"
                dir="auto"
                list="arena-games"
                placeholder="EA Sports FC, Fortnite, Tekken…"
                value={game}
                onChange={(event) => setGame(event.target.value)}
              />
              <datalist id="arena-games">
                {VIDEO_GAMES.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
            <div>
              <button type="button" className="arena-link" onClick={() => choose("")}>
                Not a video game?
              </button>
            </div>
          </>
        ) : (
          <label className="play-field">
            <span>What's the challenge?</span>
            <select
              className="arena-select"
              required
              value={type}
              onChange={(event) => choose(event.target.value as ChallengeType)}
            >
              <option value="" disabled>
                Choose a sport or challenge
              </option>
              {CHALLENGE_TYPES.map((one) => (
                <option key={one} value={one}>
                  {one === "OWN" ? "+ Other sport or your own" : challengeName(one)}
                </option>
              ))}
            </select>
          </label>
        )}
        {own ? (
          <>
            <label className="play-field">
              <span>Name your challenge</span>
              <input
                className="play-input"
                required
                maxLength={ARENA_TITLE_MAX}
                autoComplete="off"
                dir="auto"
                placeholder="Keepie-uppies, plank, arm wrestling…"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <PlayChoices
              legend="How do you win?"
              name="way"
              layout="pills"
              required={winRule === null}
              value={winRule === null ? way : ""}
              onChange={(value) => {
                setWay(value as ArenaRuleSet);
                setWinRule(null);
              }}
              options={OWN_WAYS_TO_WIN.map((value) => ({ value, label: challengeRule(value) }))}
            />
            {winRule === null ? (
              <button
                type="button"
                className="arena-quiet"
                onClick={() => {
                  // In the athletes' own words only they, or the crowd, can say who won.
                  setWay("OWN_BEST_V1");
                  setWinRule("");
                }}
              >
                <span>
                  <span aria-hidden="true">+ </span>Add how you win
                </span>
              </button>
            ) : (
              <label className="play-field">
                <span>Your way to win</span>
                <input
                  className="play-input"
                  required
                  autoFocus
                  maxLength={ARENA_RULE_MAX}
                  autoComplete="off"
                  dir="auto"
                  placeholder="First to pin twice…"
                  value={winRule}
                  onChange={(event) => setWinRule(event.target.value)}
                />
              </label>
            )}
          </>
        ) : null}
        {ruleSet && amounts.length ? (
          <PlayChoices
            legend={rules?.unit === "ROUNDS" ? "How many rounds?" : "How far?"}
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
        {ruleSet && !own ? <ChallengeRules ruleSet={ruleSet} /> : null}
        {ruleSet ? <RuleLines lines={lines} onChange={setLines} /> : null}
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
        {decidedBy === "ATHLETES" && !anyone ? (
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
                ? t("arenaLabels.publicChallengeLeaderboard")
                : t("arenaLabels.privateChallengeLeaderboard")}
            </p>
          </PlayChoices>
        ) : null}
      </PlayStep>
      <PlayStep id="when" title={live ? "When do you go live?" : "When and where?"}>
        <StartTimeField key={decidedBy} active={step === "when"} />
        {live ? (
          <p className="play-hint">
            Everyone sees the time and can come and watch. If one of you doesn't go live, the other
            wins.
          </p>
        ) : (
          <>
            <PlaceField />
            <p className="play-hint">
              Everyone who sees the challenge sees the time. Only you two see the place.
            </p>
          </>
        )}
        <Over16Check />
      </PlayStep>
    </ArenaForm>
  );
}
