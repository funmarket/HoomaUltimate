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
  touch,
}: {
  candidates?: readonly MatchRefereeCandidate[] | undefined;
  username: string;
  onChange: (username: string) => void;
  disabled: boolean;
  touch?: boolean;
}) {
  if (!candidates?.length) return null;
  if (touch) {
    return (
      <div
        className="referee-board-panel__candidates"
        role="group"
        aria-label="Match-associated referees"
      >
        {candidates.map((candidate) => (
          <button
            key={candidate.username}
            type="button"
            className="referee-board-panel__action"
            aria-pressed={username === candidate.username}
            disabled={disabled}
            onClick={() => onChange(candidate.username)}
          >
            {candidate.displayName}
            <span className="referee-board-panel__candidate-role">
              {candidate.roles.map((role) => roleLabel[role]).join(", ")}
            </span>
          </button>
        ))}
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
