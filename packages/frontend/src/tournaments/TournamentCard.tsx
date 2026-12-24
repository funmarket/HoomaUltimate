import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { TournamentSummary } from "@hooma/contracts/tournaments";
import { useTeamsText } from "../teams/use-teams-text";
import { formatLabel, statusLabel, statusTone, competitionLabel } from "./tournament-format";

/** A tournament on the shared football artwork, in the same card frame as the Teams match card. */
export function TournamentCard({
  tournament,
  to,
}: {
  readonly tournament: TournamentSummary;
  readonly to: string;
}) {
  const t = useTeamsText();
  return (
    <article className="team-match-card tournament-card tournament-card--hub">
      <Link className="team-match-card__link" to={to} aria-label={tournament.name} />
      <div className="team-match-card__top">
        <span className="team-match-card__eyebrow tournament-card__format">
          {competitionLabel(t, tournament.competition)} · {formatLabel(t, tournament.format)}
        </span>
        <span
          className={`team-match-card__status team-match-card__status--${statusTone(tournament.status)}`}
        >
          {statusLabel(t, tournament.status)}
        </span>
      </div>
      <h3 className="tournament-card__name">{tournament.name}</h3>
      <p className="tournament-card__meta">
        {t("tournamentTeamsCount", {
          count: tournament.acceptedTeams,
          total: tournament.maxTeams,
        })}
      </p>
      <span
        className="hooma-touch-action hooma-touch-action--metallic hooma-touch-action--cue tournament-card__open"
        aria-hidden="true"
      >
        {t("openCompetition")} <ArrowRight />
      </span>
    </article>
  );
}
