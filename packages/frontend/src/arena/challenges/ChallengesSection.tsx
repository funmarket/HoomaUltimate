import { useParams } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import type { ArenaVisit } from "../use-athlete-actions";
import { LiveNow } from "../live/LiveNow";
import { MyChallenges } from "./MyChallenges";
import { PublicChallenges } from "./PublicChallenges";

/** Your own challenges first, then the ones across HOOMA that both athletes made public. */
export function ChallengesSection({ me }: ArenaVisit) {
  const { authenticationHref } = useHoomaFrontend();
  const { challengeId } = useParams();
  const signInHref = me ? null : authenticationHref(arenaPath.challenges(challengeId));
  return (
    <>
      <LiveNow />
      {me ? (
        <MyChallenges userId={me.id} openId={challengeId ?? null} />
      ) : signInHref ? (
        <a className="hooma-touch-action arena-join" href={signInHref}>
          Sign in to see your challenges
        </a>
      ) : null}
      <PublicChallenges title="Across HOOMA" without={me?.presentation.username} />
    </>
  );
}
