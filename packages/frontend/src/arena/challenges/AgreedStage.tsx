import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { createArenaLiveApi } from "../live/arena-live-api";
import type { ChallengeStage } from "./challenge-stage";
import { MoveTime } from "./MoveTime";
import { FaceOff, Facts, Note, ShareStage, type StageProps } from "./stage-parts";

/** An agreed challenge until it is decided: to come, about to go live, or live. */
export function AgreedStage({ stage, ...props }: StageProps & { readonly stage: ChallengeStage }) {
  const { api, challenge, busy, act, begin } = props;
  const { transport } = useHoomaFrontend();
  const live = useMemo(() => createArenaLiveApi(transport), [transport]);
  const { id } = challenge;
  const crowd = challenge.decidedBy === "CROWD";
  const livePage = (
    <Link className="arena-quiet" to={arenaPath.live(id)}>
      Live page
    </Link>
  );
  if (stage === "onair")
    return (
      <>
        <FaceOff challenge={challenge} />
        <Note>
          You are live. People vote while you are both live. Nobody can see the votes, not even you.
        </Note>
        <div className="arena-actions">
          <button
            type="button"
            className="arena-cta"
            disabled={busy}
            onClick={() =>
              act(async () => {
                await live.finish(id);
                return api.get(id);
              })
            }
          >
            I'M FINISHED
          </button>
          {livePage}
          <ShareStage challenge={challenge} />
        </div>
        <button
          type="button"
          className="arena-link"
          disabled={busy}
          onClick={() => begin({ kind: "LIVE", challenge })}
        >
          Change my live link
        </button>
      </>
    );
  if (stage === "closing")
    return (
      <>
        <FaceOff challenge={challenge} />
        <Note>
          Voting closes 10 minutes after you both finish. Then everyone sees who won, at the same
          moment.
        </Note>
        <div className="arena-actions">{livePage}</div>
      </>
    );
  return (
    <>
      <FaceOff challenge={challenge} />
      <Facts challenge={challenge} />
      <Note>
        {stage === "golive"
          ? "Get ready. Voting opens when you are both live."
          : crowd
            ? "It's on. Go live when it starts."
            : "It's on. Add the score within 24 hours of the start, or the challenge is removed."}
      </Note>
      <div className="arena-actions">
        {stage === "golive" ? (
          <button
            type="button"
            className="arena-cta"
            onClick={() => begin({ kind: "LIVE", challenge })}
          >
            GO LIVE
          </button>
        ) : crowd ? null : (
          <button
            type="button"
            className="arena-cta"
            onClick={() => begin({ kind: "SCORE", challenge })}
          >
            ADD SCORE
          </button>
        )}
        {crowd ? livePage : null}
        <ShareStage challenge={challenge} />
      </div>
      <MoveTime {...props} />
    </>
  );
}
