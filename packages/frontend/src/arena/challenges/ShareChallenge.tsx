import type { ArenaPublicChallenge } from "@hooma/contracts/arena";
import { useArena } from "../arena-context";
import { arenaPath } from "../arena-path";
import { shortName } from "../athlete-name";
import "../arena-parts.css";
import { agreedText } from "./arena-challenge-text";
import { ChallengePoster } from "./ChallengePoster";

type Sent = Pick<
  ArenaPublicChallenge,
  "id" | "ruleSet" | "amount" | "title" | "challenger" | "challenged"
> & {
  /** Settled live, so the crowd has a page to watch it on. */
  readonly live: boolean;
  readonly over: boolean;
};

/** Where somebody who was sent this challenge sees it. */
const whereSeen = ({ id, live, over }: Sent) =>
  live ? arenaPath.live(id) : over ? arenaPath.results() : arenaPath.challenges();

/** Sends one challenge on: the two of them, and where to see it. */
export function ShareChallenge({
  challenge,
  words = "Share",
}: {
  readonly challenge: Sent;
  readonly words?: string;
}) {
  const { share } = useArena();
  const { challenger, challenged } = challenge;
  return (
    <button
      type="button"
      className="arena-quiet"
      onClick={() =>
        share({
          message: `${shortName(challenger)} against ${shortName(challenged)} · ${agreedText(challenge)}`,
          path: whereSeen(challenge),
          card: (
            <ChallengePoster left={challenger} right={challenged} label={agreedText(challenge)} />
          ),
        })
      }
    >
      {words}
    </button>
  );
}
