import { useEffect, useState } from "react";
import type { ManagedTeam } from "../api";
import { isSignedOut } from "../http";
import { useTeamsText } from "../teams/use-teams-text";
import { TournamentTeamPick } from "./TournamentTeamPick";

/** Ask for a place with a team the viewer manages. Their teams are read only while entry is open. */
export function TournamentEnterTeam({
  enteredTeams,
  accountHref,
  busy,
  loadManagedTeams,
  enter,
}: {
  enteredTeams: ReadonlySet<string>;
  accountHref: string | null | undefined;
  busy: boolean;
  loadManagedTeams: () => Promise<ManagedTeam[]>;
  enter: (teamId: string) => Promise<boolean>;
}) {
  const t = useTeamsText();
  const [managed, setManaged] = useState<ManagedTeam[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "guest" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setStatus("loading");
    loadManagedTeams().then(
      (teams) => {
        if (!current) return;
        setManaged(teams);
        setStatus("ready");
      },
      (reason) => {
        if (!current) return;
        setManaged([]);
        setStatus(isSignedOut(reason) ? "guest" : "error");
      },
    );
    return () => {
      current = false;
    };
  }, [loadManagedTeams, attempt]);

  const enterable = managed.filter((team) => !enteredTeams.has(team.id));
  if (status === "guest")
    return accountHref ? (
      <a className="hooma-solid-action" href={accountHref}>
        {t("enterGuest")}
      </a>
    ) : null;
  return (
    <section className="tournament-panel" aria-label={t("enterTitle")}>
      <h2>{t("enterTitle")}</h2>
      {status === "loading" ? <p role="status">{t("loadingTeams")}</p> : null}
      {status === "error" ? (
        <div className="tournament-panel__failure" role="alert">
          <p>{t("enterLoadFailed")}</p>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {t("tryAgain")}
          </button>
        </div>
      ) : null}
      {status === "ready" && !enterable.length ? <p>{t("enterNone")}</p> : null}
      {enterable.length ? (
        <>
          <p>{t("enterNote")}</p>
          <ul className="tournament-picks">
            {enterable.map((team) => (
              <TournamentTeamPick
                key={team.id}
                team={team}
                action={t("enterAction")}
                label={t("enterNamed", { team: team.name })}
                disabled={busy}
                onPick={() => void enter(team.id)}
              />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
