import type { ReactNode } from "react";
import type { ArenaPublicChallenge } from "@hooma/contracts/arena";
import { shortName } from "../athlete-name";
import "../arena-parts.css";
import {
  agreedText,
  challengeName,
  crowdShare,
  decidedText,
  outcomeText,
  votesIn,
  whenText,
} from "./arena-challenge-text";
import { ChallengePoster } from "./ChallengePoster";
import { CrowdBar } from "./CrowdBar";

/** One public challenge: the two athletes, how it stands, and what a visitor can do. */
export function PosterCard({
  challenge,
  note,
  children,
}: {
  readonly challenge: ArenaPublicChallenge;
  readonly note?: string;
  readonly children?: ReactNode;
}) {
  const { challenger, challenged, tally, startsAt } = challenge;
  const over = challenge.state === "COMPLETED";
  const [left, right] = [shortName(challenger), shortName(challenged)];
  const coming = startsAt ? `${whenText(startsAt)} · live` : "They confirm the score themselves";
  return (
    <article aria-label={`${left} against ${right}`}>
      <ChallengePoster
        left={challenger}
        right={challenged}
        label={
          over
            ? `${outcomeText(challenge)} · ${challengeName(challenge.ruleSet)}`
            : agreedText(challenge)
        }
      />
      {over && tally && votesIn(tally) ? (
        <CrowdBar left={left} right={right} share={crowdShare(tally)} />
      ) : null}
      <p className="arena-canvas arena-note">{note ?? (over ? decidedText(challenge) : coming)}</p>
      {children}
    </article>
  );
}
