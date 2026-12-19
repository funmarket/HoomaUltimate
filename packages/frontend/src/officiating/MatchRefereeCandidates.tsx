import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";

const roleLabel = {
  COACH: "Coach",
  MANAGER: "Manager",
  PLAYER: "Player",
  ORGANIZER: "Organizer",
} as const;

export function MatchRefereeCandidates({
  candidates,
  username,
  onChange,
  disabled,
  touch = false,
}: {
  candidates?: readonly MatchRefereeCandidate[] | undefined;
  username: string;
  onChange: (username: string) => void;
  disabled: boolean;
  /** Renders tappable choices instead of a native select, for phone-first panels. */
  touch?: boolean;
}) {
  if (!candidates?.length) return null;
  if (touch) {
    return (
      <div
        className="referee-board-panel__choices-group"
        role="group"
        aria-label="Match-associated referees"
      >
        <span>Match-associated referees</span>
        <div className="referee-board-panel__choices">
          {candidates.map((candidate) => (
            <button
              key={candidate.username}
              type="button"
              aria-pressed={username === candidate.username}
              disabled={disabled}
              onClick={() => onChange(candidate.username)}
            >
              {candidate.displayName}
              <small>
                {" "}
                @{candidate.username} · {candidate.roles.map((role) => roleLabel[role]).join(", ")}
              </small>
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <label className="hooma-field">
      <span>Match-associated referees</span>
      <select
        value={candidates.some((candidate) => candidate.username === username) ? username : ""}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        <option value="">Choose a coach, manager or player</option>
        {candidates.map((candidate) => (
          <option key={candidate.username} value={candidate.username}>
            {candidate.displayName} (@{candidate.username}) ·{" "}
            {candidate.roles.map((role) => roleLabel[role]).join(", ")}
          </option>
        ))}
      </select>
    </label>
  );
}
