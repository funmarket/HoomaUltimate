import type { TournamentDetail } from "@hooma/contracts/tournaments";
import { TeamBadge } from "@hooma/ui/team";
import { useTeamsText } from "../teams/use-teams-text";

const SHOWN_PLACES = 16;

/** The places in the tournament while registration is open: accepted crests, then the open ones. */
export function TournamentField({ detail }: { readonly detail: TournamentDetail }) {
  const t = useTeamsText();
  const teams = detail.entries.filter((entry) => entry.status === "ACCEPTED");
  const shown = Math.min(detail.maxTeams, SHOWN_PLACES);
  const left = Math.max(detail.maxTeams - detail.acceptedTeams, 0);
  return (
    <section className="tournament-field" aria-label={t("fieldTitle")}>
      <p className="tournament-field__count">
        <strong>
          <bdi>
            {detail.acceptedTeams}/{detail.maxTeams}
          </bdi>
        </strong>
        <span>{t("fieldTitle")}</span>
        <span className="tournament-field__left">
          {left ? t("fieldLeft", { count: left }) : t("fieldFull")}
        </span>
      </p>
      <ul className="tournament-field__places">
        {Array.from({ length: shown }, (_, index) => {
          const entry = teams[index];
          return (
            <li key={entry?.id ?? `open-${index}`} aria-hidden={entry ? undefined : true}>
              {entry ? (
                <TeamBadge
                  name={entry.team?.name ?? t("unavailableTeam")}
                  src={entry.team?.badgeUrl ?? null}
                  className="tournament-field__crest"
                />
              ) : (
                <span className="tournament-field__open">+</span>
              )}
            </li>
          );
        })}
        {detail.maxTeams > shown ? <li>+{detail.maxTeams - shown}</li> : null}
      </ul>
    </section>
  );
}
