import "./referee.css";

/**
 * The organizer's surface for the optional referee of one fixture: switch live refereeing on or off and
 * see who is assigned. Presentational and separate from the assigned official's live room. Changing the
 * referee is offered only when the owning domain says the viewer has that authority (`canManage`); the
 * server remains the authority, and a missing command renders the control disabled.
 */

export type RefereeAssignmentState = "PENDING" | "ACCEPTED";

export interface RefereeActivationCardProps {
  /** Whether live refereeing is on for this fixture. It is optional per fixture. */
  readonly enabled: boolean;
  /** The assigned official, or null when none is assigned yet. */
  readonly assignee: { readonly name: string; readonly state: RefereeAssignmentState } | null;
  /** Whether the viewer may turn refereeing on or off and change the assignee. */
  readonly canManage: boolean;
  readonly pending?: boolean;
  readonly onToggle?: ((enabled: boolean) => void) | undefined;
  readonly onChangeReferee?: (() => void) | undefined;
}

const ASSIGNMENT_LABEL: Record<RefereeAssignmentState, string> = {
  PENDING: "assignment pending",
  ACCEPTED: "assignment accepted",
};

export function RefereeActivationCard(props: RefereeActivationCardProps) {
  const { enabled, assignee, canManage, pending = false, onToggle, onChangeReferee } = props;
  return (
    <section className="referee-activation" aria-label="Live refereeing">
      <div className="referee-activation__head">
        <h3 className="referee-room__section">Live refereeing</h3>
        <span className="referee-activation__chip">Optional</span>
      </div>

      <div className="referee-activation__card">
        <div>
          <p className="referee-room__title">
            {enabled ? "On for this fixture" : "Off for this fixture"}
          </p>
          <p className="referee-room__muted">
            {enabled
              ? "Only the assigned official sees the live tools."
              : "Record a final score afterward."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Live refereeing for this fixture"
          className="referee-activation__switch"
          disabled={!canManage || !onToggle || pending}
          onClick={() => onToggle?.(!enabled)}
        />
      </div>

      {enabled ? (
        <div className="referee-activation__card referee-activation__card--stack">
          <p className="referee-room__muted">Assigned official</p>
          {assignee ? (
            <p className="referee-room__title">
              {assignee.name} · {ASSIGNMENT_LABEL[assignee.state]}
            </p>
          ) : (
            <p className="referee-room__title">Assign one eligible HOOMA referee.</p>
          )}
          {canManage ? (
            <button
              type="button"
              className="referee-room__action"
              disabled={!onChangeReferee || pending}
              onClick={() => onChangeReferee?.()}
            >
              {assignee ? "Change referee ›" : "Assign referee ›"}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="referee-room__muted">
          Turn on to assign one eligible HOOMA referee. Only that official sees the live tools.
        </p>
      )}
    </section>
  );
}
