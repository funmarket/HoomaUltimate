import { whenText } from "./arena-challenge-text";
import { Note, type StageProps } from "./stage-parts";

/** An agreed challenge's time: the other athlete's proposal to answer, or a way to make one. */
export function MoveTime({ api, challenge, name, busy, act, begin }: StageProps) {
  const { id, settle: proposed, viewerRole } = challenge;
  if (proposed && proposed.proposedByRole !== viewerRole)
    return (
      <>
        <Note>{`${name} proposes a new time: ${whenText(proposed.startsAt)}.`}</Note>
        <div className="arena-actions">
          <button
            type="button"
            className="arena-cta"
            data-tone="blue"
            disabled={busy}
            onClick={() => act(() => api.acceptMove(id, proposed.startsAt))}
          >
            AGREE
          </button>
          <button
            type="button"
            className="arena-quiet"
            disabled={busy}
            onClick={() => act(() => api.refuseMove(id))}
          >
            Keep our time
          </button>
        </div>
      </>
    );
  return (
    <>
      {proposed ? (
        <Note>{`You proposed ${whenText(proposed.startsAt)}. Waiting for ${name}.`}</Note>
      ) : null}
      <button
        type="button"
        className="arena-link"
        onClick={() => begin({ kind: "MOVE", challenge })}
      >
        Change the time
      </button>
    </>
  );
}
