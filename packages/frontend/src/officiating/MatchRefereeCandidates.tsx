import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { refereeAppointmentCopy } from "./referee-appointment-copy";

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
  const { language } = useHoomaTranslation();
  const copy = refereeAppointmentCopy(language);
  if (!candidates?.length) return null;
  return (
    <label className="hooma-touch-field">
      <span>{copy.candidates}</span>
      <select
        value={candidates.some((candidate) => candidate.username === username) ? username : ""}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        <option value="">{copy.candidatesHint}</option>
        {candidates.map((candidate) => (
          <option key={candidate.username} value={candidate.username}>
            {candidate.displayName} (@{candidate.username}) ·{" "}
            {candidate.roles.map((role) => copy[role]).join(", ")}
          </option>
        ))}
      </select>
    </label>
  );
}
