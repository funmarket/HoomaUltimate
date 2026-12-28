import type { ArenaChallenge } from "@hooma/contracts/arena";
import "../arena-parts.css";
import type { ArenaChallengeApi } from "./arena-challenge-api";
import type { ArenaFormStart } from "./ArenaForm";
import { agreedText, scoreText, whenText } from "./arena-challenge-text";
import { currentScore, sidesOf } from "./challenge-stage";
import { ChallengePoster } from "./ChallengePoster";
import { ShareChallenge } from "./ShareChallenge";
import "./challenge-sheet.css";
import { ChallengeRules } from "./WrittenRules";

export type StageProps = {
  readonly api: ArenaChallengeApi;
  readonly challenge: ArenaChallenge;
  /** What the opponent is called here. */
  readonly name: string;
  readonly busy: boolean;
  readonly act: (operation: () => Promise<ArenaChallenge>) => void;
  readonly begin: (start: ArenaFormStart) => void;
};

/** The two of them, the member always on the left. */
export function FaceOff({
  challenge,
  label = agreedText(challenge),
}: {
  readonly challenge: ArenaChallenge;
  readonly label?: string;
}) {
  const { viewer, opponent } = sidesOf(challenge);
  return <ChallengePoster left={viewer} right={opponent} label={label} />;
}

type Terms = Pick<
  ArenaChallenge,
  "settle" | "visibility" | "place" | "decidedBy" | "startsAt" | "ruleSet" | "winRule" | "rules"
> &
  Partial<Pick<ArenaChallenge, "status">>;

export function Facts({ challenge }: { readonly challenge: Terms }) {
  const { visibility, place } = challenge;
  // A time proposed to settle a refused score; a move of an agreed challenge is shown apart.
  const settling = challenge.status === "DISPUTED" ? challenge.settle : null;
  const live = challenge.decidedBy === "CROWD" || settling !== null;
  const startsAt = settling?.startsAt ?? challenge.startsAt;
  const facts = [
    ["Settled by", live ? "The crowd, live" : "Your two scores"],
    ["When", whenText(startsAt)],
    ["Place", live ? null : place],
    ["Seen by", live || visibility === "PUBLIC" ? "Everyone" : "Only you two"],
  ] as const;
  return (
    <>
      <dl className="challenge-facts">
        {facts.map(([name, value]) =>
          value ? (
            <div key={name}>
              <dt>{name}</dt>
              <dd dir="auto">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      <ChallengeRules {...challenge} />
    </>
  );
}

/** The score that was written, the member's own first. */
export function Scores({
  challenge,
  name,
}: {
  readonly challenge: ArenaChallenge;
  readonly name: string;
}) {
  const score = currentScore(challenge);
  if (!score) return null;
  const { challengerScore, challengedScore } = score;
  const [mine, theirs] =
    challenge.viewerRole === "CHALLENGER"
      ? [challengerScore, challengedScore]
      : [challengedScore, challengerScore];
  return (
    <div className="challenge-scores">
      <div>
        You
        <output>{scoreText(challenge.ruleSet, mine, theirs)}</output>
      </div>
      <span>VS</span>
      <div>
        <span dir="auto">{name}</span>
        <output>{scoreText(challenge.ruleSet, theirs, mine)}</output>
      </div>
    </div>
  );
}

/** Share, from the member's own challenge. */
export const ShareStage = ({
  challenge,
  words,
}: {
  readonly challenge: ArenaChallenge;
  readonly words?: string;
}) => (
  <ShareChallenge
    words={words ?? "Share"}
    challenge={{
      ...challenge,
      live: challenge.decidedBy === "CROWD" || challenge.settle !== null,
      over: challenge.status === "COMPLETED",
    }}
  />
);

export const Note = ({ children }: { readonly children: string }) => (
  <p className="arena-note">{children}</p>
);
