import type { RideTeams } from "@hooma/contracts/rides";

export const NO_TEAMS: RideTeams = { teamA: "", teamB: "" };
const MAX_LENGTH = 60;

/** Both names, and two different ones; anything else is saved without teams. */
export function completeTeams({ teamA, teamB }: RideTeams): RideTeams | null {
  const teams = { teamA: teamA.trim(), teamB: teamB.trim() };
  const complete =
    teams.teamA && teams.teamB && teams.teamA.toLowerCase() !== teams.teamB.toLowerCase();
  return complete ? teams : null;
}

/** The optional match of a stadium ride. It only tells the driver which game it is. */
export function RideTeamsFields({
  teams,
  onChange,
}: {
  readonly teams: RideTeams;
  readonly onChange: (teams: RideTeams) => void;
}) {
  const started = Boolean(teams.teamA.trim() || teams.teamB.trim());
  return (
    <fieldset className="ride-teams" aria-describedby="ride-teams-hint">
      <legend>Which match? (optional)</legend>
      <div className="ride-teams__row">
        <input
          className="play-input"
          aria-label="Team A"
          placeholder="Team A"
          value={teams.teamA}
          maxLength={MAX_LENGTH}
          onChange={(event) => onChange({ ...teams, teamA: event.target.value })}
        />
        <span aria-hidden="true">vs</span>
        <input
          className="play-input"
          aria-label="Team B"
          placeholder="Team B"
          value={teams.teamB}
          maxLength={MAX_LENGTH}
          onChange={(event) => onChange({ ...teams, teamB: event.target.value })}
        />
      </div>
      <small id="ride-teams-hint">
        {started && !completeTeams(teams)
          ? "Enter two different teams to show the match, or leave both empty."
          : "Helps your driver find the right match."}
      </small>
    </fieldset>
  );
}
