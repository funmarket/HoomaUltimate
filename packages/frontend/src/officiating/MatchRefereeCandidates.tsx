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
}: {
  candidates?: readonly MatchRefereeCandidate[] | undefined;
  username: string;
  onChange: (username: string) => void;
  disabled: boolean;
}) {
  if (!candidates?.length) return null;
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
