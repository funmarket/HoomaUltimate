import { Link } from "react-router-dom";
import { TeamPeopleIcon } from "@hooma/ui";
import type { TournamentSummary } from "@hooma/contracts/tournaments";
import { formatLabel, statusLabel, statusTone } from "./tournament-format";

/** A tournament on the shared football artwork, in the same card frame as the Teams match card. */
export function TournamentCard({
  tournament,
  to,
}: {
  readonly tournament: TournamentSummary;
  readonly to: string;
}) {
  const filled = Math.min(100, Math.round((tournament.acceptedTeams / tournament.maxTeams) * 100));
  return (
    <article className="team-match-card tournament-card">
      <Link className="team-match-card__link" to={to} aria-label={tournament.name} />
      <div className="team-match-card__top">
        <span className="team-match-card__eyebrow">
          {formatLabel(tournament.format)} · Knockout
        </span>
        <span
          className={`team-match-card__status team-match-card__status--${statusTone(tournament.status)}`}
        >
          {statusLabel(tournament.status)}
        </span>
      </div>
      <h3 className="tournament-card__name">{tournament.name}</h3>
      <ul className="team-match-card__meta">
        <li>
          <TeamPeopleIcon />
          <span>
            {tournament.acceptedTeams} of {tournament.maxTeams} teams
          </span>
        </li>
      </ul>
      <div
        className="tournament-card__capacity"
        role="progressbar"
        aria-label="Teams confirmed"
        aria-valuemin={0}
        aria-valuemax={tournament.maxTeams}
        aria-valuenow={tournament.acceptedTeams}
      >
        <span style={{ width: `${filled}%` }} />
      </div>
    </article>
  );
}
