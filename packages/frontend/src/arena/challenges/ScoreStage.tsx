import type { ChallengeStage } from "./challenge-stage";
import { currentScore } from "./challenge-stage";
import { MoveTime } from "./MoveTime";
import { FaceOff, Facts, Note, Scores, ShareStage, type StageProps } from "./stage-parts";

/** The two athletes settling it themselves, or handing it to the crowd. */
export function ScoreStage({ stage, ...props }: StageProps & { readonly stage: ChallengeStage }) {
  const { api, challenge, name, busy, act, begin } = props;
  const { id, settle } = challenge;
  const leave = (
    <button
      type="button"
      className="arena-link"
      disabled={busy}
      onClick={() => act(() => api.leaveUnsettled(id))}
    >
      Leave it with no result
    </button>
  );
  switch (stage) {
    case "report":
      return (
        <>
          <FaceOff challenge={challenge} />
          <h3 className="challenge-ask">How did it end?</h3>
          <div className="arena-actions">
            <button
              type="button"
              className="arena-cta"
              onClick={() => begin({ kind: "SCORE", challenge })}
            >
              ADD SCORE
            </button>
            <ShareStage challenge={challenge} />
          </div>
          <Note>Add it within 24 hours of the start, or the challenge is removed.</Note>
          <MoveTime {...props} />
        </>
      );
    case "waiting":
      return (
        <>
          <Scores challenge={challenge} name={name} />
          <Note>
            {`${name} has 24 hours to confirm. With no answer there is no result, and nobody's percentage changes.`}
          </Note>
          <div className="arena-actions">
            <ShareStage challenge={challenge} words="Remind" />
          </div>
          <button
            type="button"
            className="arena-link"
            onClick={() => begin({ kind: "SCORE", challenge })}
          >
            Correct the score
          </button>
        </>
      );
    case "confirm": {
      const revision = currentScore(challenge)?.revision ?? 0;
      return (
        <>
          <h3 className="challenge-ask">{name} says this is the score. Right?</h3>
          <Scores challenge={challenge} name={name} />
          <div className="arena-actions">
            <button
              type="button"
              className="arena-cta"
              data-tone="blue"
              disabled={busy}
              onClick={() => act(() => api.answer(id, { revision, correct: true }))}
            >
              YES, CONFIRM
            </button>
            <button
              type="button"
              className="arena-quiet"
              disabled={busy}
              onClick={() => act(() => api.answer(id, { revision, correct: false }))}
            >
              No, it's wrong
            </button>
          </div>
        </>
      );
    }
    case "settle":
      return (
        <>
          <FaceOff challenge={challenge} />
          <h3 className="challenge-ask">{name} wants to settle it live.</h3>
          <Facts challenge={challenge} />
          <Note>
            The crowd votes and that is the final result. If one of you doesn't go live, the other
            wins.
          </Note>
          <div className="arena-actions">
            <button
              type="button"
              className="arena-cta"
              disabled={busy || !settle}
              onClick={() => settle && act(() => api.acceptSettle(id, settle.startsAt))}
            >
              AGREE
            </button>
            <button
              type="button"
              className="arena-quiet"
              disabled={busy}
              onClick={() => begin({ kind: "SETTLE", challenge })}
            >
              Other time
            </button>
          </div>
          {leave}
        </>
      );
    case "settling":
      return (
        <>
          <FaceOff challenge={challenge} />
          <Facts challenge={challenge} />
          <Note>
            {`${name} has to agree to the time. If they refuse or don't answer, there is no result.`}
          </Note>
          {leave}
        </>
      );
    default:
      return (
        <>
          <FaceOff challenge={challenge} />
          <h3 className="challenge-ask">You don't agree. Settle it live.</h3>
          <Note>You do it again, live. The crowd votes and that is the final result.</Note>
          <div className="arena-actions">
            <button
              type="button"
              className="arena-cta"
              onClick={() => begin({ kind: "SETTLE", challenge })}
            >
              PICK A TIME
            </button>
          </div>
          {leave}
        </>
      );
  }
}
