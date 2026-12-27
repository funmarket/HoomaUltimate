import { ChevronDown } from "lucide-react";
import { athleteName } from "../athlete-name";
import { bothTakePart, type OwnChallenge } from "./own-challenge";

/** What this athlete can do with the challenge now, and the way to its details. */
export function ChallengeActions({
  api,
  challenge,
  busy,
  perform,
  begin,
  open,
  onToggle,
}: OwnChallenge & { readonly open: boolean; readonly onToggle: () => void }) {
  const { id, status, visibility, viewerRole } = challenge;
  const canAct = bothTakePart(challenge);
  const invited = status === "PENDING" && viewerRole === "CHALLENGED";
  const proposal = status === "RESULT_PENDING" ? challenge.resultProposals.at(-1) : undefined;
  const plain = "hooma-touch-action";
  const primary = `${plain} ${plain}--primary`;
  const due = challenge.resultDueAt
    ? new Date(challenge.resultDueAt).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";
  return (
    <div className="arena-challenge-actions">
      {invited ? (
        <>
          {visibility === "PUBLIC" ? (
            <p className="arena-challenge-ask">
              {athleteName(challenge.challenger)} wants everyone to see this one. You can keep it
              between you.
            </p>
          ) : null}
          <button
            type="button"
            className={primary}
            disabled={busy || !canAct}
            onClick={() => perform(() => api.accept(id, visibility), "Challenge accepted.")}
          >
            Accept
          </button>
          {visibility === "PUBLIC" ? (
            <button
              type="button"
              className={plain}
              disabled={busy || !canAct}
              onClick={() =>
                perform(() => api.accept(id, "PRIVATE"), "Challenge accepted. Only you two see it.")
              }
            >
              Accept, only us
            </button>
          ) : null}
          <button
            type="button"
            className={plain}
            disabled={busy}
            onClick={() => perform(() => api.transition(id, "decline"), "Challenge declined.")}
          >
            Decline
          </button>
          <button
            type="button"
            className={plain}
            disabled={busy || !canAct}
            onClick={() => begin({ kind: "COUNTER", challenge })}
          >
            Suggest another time
          </button>
        </>
      ) : null}
      {status === "PENDING" && !invited ? (
        <button
          type="button"
          className={plain}
          disabled={busy}
          onClick={() => perform(() => api.transition(id, "cancel"), "Challenge cancelled.")}
        >
          Cancel
        </button>
      ) : null}
      {canAct && status === "ACCEPTED" && !challenge.liveVotePending ? (
        <button
          type="button"
          className={primary}
          onClick={() => begin({ kind: "RESULT", challenge })}
        >
          Enter the result
        </button>
      ) : null}
      {proposal?.submittedByRole === viewerRole ? (
        <>
          <p className="arena-challenge-ask">
            Waiting for the other athlete’s result.{due ? ` Yours counts after ${due}.` : ""}
          </p>
          <button
            type="button"
            className={plain}
            onClick={() => begin({ kind: "RESULT", challenge })}
          >
            Correct the result
          </button>
        </>
      ) : canAct && proposal ? (
        <>
          <p className="arena-challenge-ask">
            The other athlete sent a result. Send yours with your photo.
            {due ? ` After ${due}, theirs counts.` : ""}
          </p>
          <button
            type="button"
            className={primary}
            onClick={() => begin({ kind: "RESULT", challenge })}
          >
            Send your result
          </button>
        </>
      ) : null}
      <button
        type="button"
        className={`${plain} arena-challenge-more`}
        aria-expanded={open}
        onClick={onToggle}
      >
        {open ? "Hide details" : "Details"}
        <ChevronDown aria-hidden="true" size={16} />
      </button>
    </div>
  );
}
