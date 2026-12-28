import type { ReactNode } from "react";
import type { ArenaPublicChallenge } from "@hooma/contracts/arena";
import { shortName } from "../athlete-name";
import "../arena-parts.css";
import {
  agreedText,
  crowdShare,
  decidedText,
  outcomeText,
  titleText,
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
  const live = challenge.decidedBy === "CROWD";
  const coming = `${whenText(startsAt)}${live ? " · live" : ""}`;
  return (
    <article aria-label={`${left} against ${right}`}>
      <ChallengePoster
        left={challenger}
        right={challenged}
        label={over ? `${outcomeText(challenge)} · ${titleText(challenge)}` : agreedText(challenge)}
      />
      {over && tally && votesIn(tally) ? (
        <CrowdBar left={left} right={right} share={crowdShare(tally)} />
      ) : null}
      <p className="arena-canvas arena-note">{note ?? (over ? decidedText(challenge) : coming)}</p>
      {children}
    </article>
  );
}
