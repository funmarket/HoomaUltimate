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
      {canAct && status === "ACCEPTED" ? (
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
            Waiting for the other athlete to confirm this result.
          </p>
          <button
            type="button"
            className={plain}
            onClick={() => begin({ kind: "RESULT", challenge })}
          >
            Correct the result
          </button>
        </>
      ) : canAct && proposal?.status === "PENDING_CONFIRMATION" ? (
        <>
          <p className="arena-challenge-ask">
            The other athlete sent this result. Confirm it, or dispute it if it is wrong.
          </p>
          <button
            type="button"
            className={primary}
            disabled={busy}
            onClick={() =>
              perform(
                () => api.respondToResult(id, { revision: proposal.revision, action: "CONFIRM" }),
                "Result confirmed.",
              )
            }
          >
            Confirm result
          </button>
          <button
            type="button"
            className={`${plain} ${plain}--danger`}
            disabled={busy}
            onClick={() =>
              perform(
                () => api.respondToResult(id, { revision: proposal.revision, action: "DISPUTE" }),
                "Dispute recorded. No winner is assigned.",
              )
            }
          >
            Dispute result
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
