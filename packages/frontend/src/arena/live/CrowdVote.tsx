import { useEffect, useState } from "react";
import { Heart, Lock } from "lucide-react";
import type { ArenaLiveChallenge } from "@hooma/contracts/arena-live";
import type { ArenaSide } from "@hooma/contracts/arena-vote";

/** One tap for one athlete. How many voted is known; for whom is not, until it closes. */
export function CrowdVote({
  vote,
  names,
  choice,
  refusal,
  support,
  signInHref,
}: {
  readonly vote: NonNullable<ArenaLiveChallenge["vote"]>;
  readonly names: Readonly<Record<ArenaSide, string>>;
  readonly choice: ArenaSide | null;
  readonly refusal: string;
  /** Null for the two athletes and for whoever may not vote. */
  readonly support: ((side: ArenaSide) => void) | null;
  readonly signInHref: string | null;
}) {
  const left = useTimeLeft(vote.closesAt, vote.open);
  const button = (side: ArenaSide) => {
    const chosen = choice === side;
    const shared = { className: "live-support__one", "data-role": side };
    const words = (
      <>
        <Heart aria-hidden="true" size={20} />
        <span dir="auto">
          {chosen ? "✓ " : ""}Support {names[side]}
        </span>
        <small>{chosen ? "Your vote" : signInHref ? "Sign in to vote" : "Tap to vote"}</small>
      </>
    );
    return signInHref ? (
      <a {...shared} href={signInHref}>
        {words}
      </a>
    ) : (
      <button {...shared} type="button" aria-pressed={chosen} onClick={() => support?.(side)}>
        {words}
      </button>
    );
  };
  return (
    <>
      <p className="live-locked" role="status">
        <Lock aria-hidden="true" size={16} />
        {vote.open ? "Votes hidden" : "Voting is closed"} · {vote.total} voted
      </p>
      {vote.open && (support || signInHref) ? (
        <div className="live-support">
          {button("CHALLENGER")}
          {button("CHALLENGED")}
        </div>
      ) : null}
      {refusal ? (
        <p className="live-event__note" role="status">
          {refusal}
        </p>
      ) : null}
      <p className="live-event__note">
        {vote.open
          ? `The crowd decides. ${support ? "You can change your vote until it closes" : "It closes"} in ${left}, or sooner once they both finish.`
          : "The votes are being counted. The winner shows here in a moment."}
      </p>
    </>
  );
}

const two = (value: number) => String(value).padStart(2, "0");

function useTimeLeft(until: string, running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [until, running]);
  const seconds = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  const rest = `${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
  return hours ? `${hours}:${rest}` : rest;
}
