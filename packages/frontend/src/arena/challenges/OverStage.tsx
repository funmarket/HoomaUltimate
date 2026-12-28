import type { ArenaChallenge } from "@hooma/contracts/arena";
import { ARENA_MIN_VOTES } from "@hooma/contracts/arena-vote";
import type { HoomaGPreset } from "@hooma/contracts/whistle";
import { arenaRules } from "@hooma/contracts/arena";
import { HoomaGSay } from "../HoomaGSay";
import { crowdShare, titleText, votesIn } from "./arena-challenge-text";
import { challengeRow, sidesOf } from "./challenge-stage";
import { CrowdBar } from "./CrowdBar";
import { Rivalry } from "./Rivalry";
import { FaceOff, Note, Scores, ShareStage, type StageProps } from "./stage-parts";

/** The end: who won and why, how the two stand, and the next one. */
export function OverStage({ api, challenge, name, busy, act, begin }: StageProps) {
  const { id, status, ruleSet, amount, tally, viewerRole, resolution } = challenge;
  const { viewer, opponent } = sidesOf(challenge);
  const again = (words: string) => (
    <div className="arena-actions">
      <button
        type="button"
        className="arena-cta"
        onClick={() =>
          begin({
            kind: "CHALLENGE",
            way: ruleSet,
            title: challenge.title ?? undefined,
            winRule: challenge.winRule,
            rules: challenge.rules,
            amount,
            opponent: { username: opponent.username, name },
          })
        }
      >
        {words}
      </button>
      {status === "COMPLETED" ? <ShareStage challenge={challenge} /> : null}
    </div>
  );
  if (status !== "COMPLETED")
    return (
      <>
        <FaceOff challenge={challenge} />
        <Note>{challengeRow(challenge).says}</Note>
        {again("NEW CHALLENGE")}
      </>
    );
  const { title, face, why } = ending(challenge, name);
  const share = tally && votesIn(tally) ? crowdShare(tally) : null;
  const measured = resolution === "MATCHED_REPORTS" && arenaRules(ruleSet).measure !== "WINNER";
  return (
    <>
      <FaceOff challenge={challenge} label={`${title} · ${titleText(challenge)}`} />
      {share === null ? null : (
        <CrowdBar
          left={viewer.displayName}
          right={opponent.displayName}
          share={viewerRole === "CHALLENGER" ? share : 100 - share}
          grow
        />
      )}
      {measured ? <Scores challenge={challenge} name={name} /> : null}
      <div className="challenge-say">
        <HoomaGSay preset={face} />
      </div>
      <Note>{why}</Note>
      <Rivalry api={api} id={id} viewer={viewer} opponent={opponent} />
      {again(title === "It's a tie" ? "NEW CHALLENGE" : "REMATCH")}
      {challenge.visibility === "PUBLIC" ? (
        <button
          type="button"
          className="arena-link"
          disabled={busy}
          onClick={() => act(() => api.transition(id, "make-private"))}
        >
          Keep it between us two
        </button>
      ) : null}
    </>
  );
}

function ending(
  { resolution, winner, viewerRole, tally }: ArenaChallenge,
  name: string,
): { readonly title: string; readonly face: HoomaGPreset; readonly why: string } {
  if (resolution === "NO_RESULT" || resolution === "ADMIN_VOID") {
    const few = tally && votesIn(tally) < ARENA_MIN_VOTES;
    return {
      title: "No result",
      face: "calm",
      why: `${few ? `Fewer than ${ARENA_MIN_VOTES} people voted. ` : ""}Nobody's percentage changes.`,
    };
  }
  const won = winner === viewerRole;
  if (resolution === "NO_SHOW")
    return won
      ? { title: "You won", face: "easy", why: `${name} didn't go live.` }
      : { title: `${name} won`, face: "respect", why: "You didn't go live in time." };
  const crowd = tally !== null;
  if (!winner)
    return {
      title: "It's a tie",
      face: "how",
      why: `${crowd ? "The votes are level" : "The score is level"}. It stays a tie, or you make a new challenge.`,
    };
  return {
    title: won ? "You won" : `${name} won`,
    face: won ? "goal" : "respect",
    why: crowd ? "The crowd decided. This is final." : "You both confirmed the score.",
  };
}
