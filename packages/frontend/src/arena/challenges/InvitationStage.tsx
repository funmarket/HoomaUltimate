import { FaceOff, Facts, Note, ShareStage, type StageProps } from "./stage-parts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A challenge nobody has answered yet: to accept, or to wait for. */
export function InvitationStage({ api, challenge, name, busy, act, begin }: StageProps) {
  const { id, viewerRole, decidedBy, visibility } = challenge;
  const days = Math.max(1, Math.ceil((Date.parse(challenge.expiresAt) - Date.now()) / DAY_MS));
  return (
    <>
      <FaceOff challenge={challenge} />
      <Facts challenge={challenge} />
      {viewerRole === "CHALLENGER" ? (
        <>
          <Note>{`${name} has ${days} ${days === 1 ? "day" : "days"} to answer.`}</Note>
          <div className="arena-actions">
            <ShareStage challenge={challenge} />
            <button
              type="button"
              className="arena-quiet"
              disabled={busy}
              onClick={() => act(() => api.transition(id, "cancel"))}
            >
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="arena-actions">
            <button
              type="button"
              className="arena-cta"
              disabled={busy}
              onClick={() => act(() => api.accept(id, visibility))}
            >
              ACCEPT
            </button>
            <button
              type="button"
              className="arena-quiet"
              disabled={busy}
              onClick={() => begin({ kind: "COUNTER", challenge })}
            >
              Other time
            </button>
          </div>
          {decidedBy === "ATHLETES" && visibility === "PUBLIC" ? (
            <button
              type="button"
              className="arena-link"
              disabled={busy}
              onClick={() => act(() => api.accept(id, "PRIVATE"))}
            >
              Accept, but only us two see it
            </button>
          ) : null}
          <button
            type="button"
            className="arena-link"
            disabled={busy}
            onClick={() => act(() => api.transition(id, "decline"))}
          >
            Decline
          </button>
        </>
      )}
    </>
  );
}
