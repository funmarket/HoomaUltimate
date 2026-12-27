import { useEffect, useState } from "react";
import type { ArenaPublicChallenge } from "@hooma/contracts/arena";
import { ArenaSheet } from "../ArenaSheet";
import { shortName } from "../athlete-name";
import {
  challengeName,
  crowdShare,
  outcomeText,
  votesIn,
} from "../challenges/arena-challenge-text";
import { ChallengePoster } from "../challenges/ChallengePoster";
import { CrowdBar } from "../challenges/CrowdBar";

/** How long the bar moves before the name is said. */
const SUSPENSE_MS = 2600;

/** The moment everyone waited for: the bar moves first, then the winner is named. */
export function CrowdReveal({
  challenge,
  onClose,
}: {
  readonly challenge: ArenaPublicChallenge;
  readonly onClose: () => void;
}) {
  const [named, setNamed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setNamed(true), SUSPENSE_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const { challenger, challenged, tally } = challenge;
  if (!tally) return null;
  const outcome = challenge.winner ? outcomeText(challenge) : "It's a tie";
  return (
    <ArenaSheet title={named ? outcome : "The crowd has decided"} onClose={onClose}>
      <ChallengePoster
        left={challenger}
        right={challenged}
        label={named ? `${outcome} · ${challengeName(challenge.ruleSet)}` : "And the winner is"}
      />
      <CrowdBar
        left={shortName(challenger)}
        right={shortName(challenged)}
        share={crowdShare(tally)}
        grow
      />
      <p className="arena-note" role="status">
        {named ? `${outcome}. The crowd decided with ${votesIn(tally)} votes.` : "Counting…"}
      </p>
    </ArenaSheet>
  );
}
