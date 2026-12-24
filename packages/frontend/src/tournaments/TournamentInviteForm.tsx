import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import type { PublicTeamList, PublicTeamSummary } from "../api";
import { useTeamsText } from "../teams/use-teams-text";
import { TournamentTeamPick } from "./TournamentTeamPick";

const TYPING_PAUSE_MS = 300;

/** Invite a team: public teams are listed at once and narrow as the organizer types. */
export function TournamentInviteForm({
  excludedTeams,
  busy,
  searchTeams,
  invite,
}: {
  excludedTeams: ReadonlySet<string>;
  busy: boolean;
  searchTeams: (search: string, cursor?: string) => Promise<PublicTeamList>;
  invite: (teamId: string) => Promise<boolean>;
}) {
  const t = useTeamsText();
  const [name, setName] = useState("");
  const [query, setQuery] = useState<{ search: string; cursor?: string }>({ search: "" });
  const [teams, setTeams] = useState<PublicTeamSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const search = name.trim();
    if (search === query.search) return;
    const timer = setTimeout(() => setQuery({ search }), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [name, query.search]);

  useEffect(() => {
    let current = true;
    setStatus("loading");
    if (!query.cursor) {
      setTeams([]);
      setNextCursor(null);
    }
    void searchTeams(query.search, query.cursor).then(
      (page) => {
        if (!current) return;
        setTeams((shown) => (query.cursor ? [...shown, ...page.items] : page.items));
        setNextCursor(page.nextCursor);
        setStatus("ready");
      },
      () => {
        if (current) setStatus("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [query, searchTeams]);

  const choices = teams.filter((team) => !excludedTeams.has(team.id));
  return (
    <section className="tournament-panel" aria-label={t("inviteTitle")}>
      <h2>{t("inviteTitle")}</h2>
      <p>{t("inviteNote")}</p>
      <label className="tournament-search">
        <Search aria-hidden="true" />
        <input
          type="search"
          maxLength={80}
          aria-label={t("search")}
          placeholder={t("search")}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {choices.length ? (
        <ul className="tournament-picks">
          {choices.map((team) => (
            <TournamentTeamPick
              key={team.id}
              team={team}
              action={t("inviteAction")}
              label={t("inviteNamed", { team: team.name })}
              disabled={busy}
              onPick={() => void invite(team.id).then((sent) => sent && setName(""))}
            />
          ))}
        </ul>
      ) : null}
      {status === "loading" ? <p role="status">{t("loadingTeams")}</p> : null}
      {status === "failed" ? (
        <div className="tournament-panel__failure" role="alert">
          <p>{t("inviteLoadFailed")}</p>
          <button
            className="hooma-outline-control hooma-action"
            type="button"
            onClick={() => setQuery({ ...query })}
          >
            {t("tryAgain")}
          </button>
        </div>
      ) : null}
      {status === "ready" && !choices.length ? <p role="status">{t("inviteEmpty")}</p> : null}
      {status === "ready" && nextCursor ? (
        <button
          className="hooma-outline-control hooma-action"
          type="button"
          onClick={() => setQuery({ search: query.search, cursor: nextCursor })}
        >
          {t("more")}
        </button>
      ) : null}
    </section>
  );
}
