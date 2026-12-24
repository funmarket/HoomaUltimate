import { TeamBadge } from "@hooma/ui/team";

/** One team to invite or enter: crest, name, HOOMA, and the single action that fits. */
export function TournamentTeamPick({
  team,
  action,
  label,
  disabled,
  onPick,
}: {
  readonly team: {
    readonly name: string;
    readonly badgeUrl: string | null;
    readonly city: string | null;
    readonly houma: string | null;
  };
  readonly action: string;
  /** Names the team for screen readers, e.g. "Invite Raiders". */
  readonly label: string;
  readonly disabled: boolean;
  readonly onPick: () => void;
}) {
  const place = [team.houma, team.city].filter(Boolean).join(", ");
  return (
    <li className="tournament-pick">
      <TeamBadge name={team.name} src={team.badgeUrl} className="tournament-pick__crest" />
      <span className="tournament-pick__name">
        <strong dir="auto">{team.name}</strong>
        {place ? <small dir="auto">{place}</small> : null}
      </span>
      <button
        type="button"
        className="hooma-solid-action"
        aria-label={label}
        disabled={disabled}
        onClick={onPick}
      >
        {action}
      </button>
    </li>
  );
}
