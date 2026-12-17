import { useEffect, useState } from "react";
import type { PublicTeamList } from "../api";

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
  const [name, setName] = useState("");
  const [query, setQuery] = useState<{ search: string; cursor?: string } | null>(null);
  const [page, setPage] = useState<PublicTeamList | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    if (!query) return;
    let current = true;
    void searchTeams(query.search, query.cursor).then(
      (result) => {
        if (current) setPage(result);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [query, searchTeams]);

  const choices = page?.items.filter((team) => !excludedTeams.has(team.id)) ?? [];
  const chosen = choices.some((team) => team.id === selected) ? selected : "";
  function search(search: string, cursor?: string) {
    setSelected("");
    setPage(null);
    setFailed(false);
    setQuery({ search, ...(cursor && { cursor }) });
  }

  return (
    <section className="panel tournaments-form" aria-label="Tournament team invitation">
      <h3>Invite a team</h3>
      <p className="muted">
        An invitation doesn’t reserve a place. The team must accept before registration closes.
      </p>
      <form
        className="tournaments-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim().length >= 2) search(name.trim());
        }}
      >
        <label className="hooma-field">
          <span>Team name</span>
          <input
            type="search"
            required
            minLength={2}
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button
          className="hooma-outline-control hooma-action"
          type="submit"
          disabled={busy || name.trim().length < 2}
        >
          Find teams
        </button>
      </form>
      {query && !page && !failed ? <p role="status">Looking for teams…</p> : null}
      {failed && query ? (
        <div role="alert">
          <p>Could not load teams.</p>
          <button
            className="hooma-outline-control hooma-action"
            type="button"
            onClick={() => search(query.search, query.cursor)}
          >
            Retry search
          </button>
        </div>
      ) : null}
      {page && !choices.length ? (
        <p className="muted" role="status">
          No eligible teams on this page.
        </p>
      ) : null}
      {choices.length ? (
        <form
          className="tournaments-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (chosen && !busy)
              void invite(chosen).then((ok) => {
                if (ok) setSelected("");
              });
          }}
        >
          <label className="hooma-field">
            <span>Team to invite</span>
            <select value={chosen} required onChange={(event) => setSelected(event.target.value)}>
              <option value="">Choose a team</option>
              {choices.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                  {team.city ? ` · ${team.city}` : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            className="hooma-outline-control hooma-action hooma-outline-control--primary"
            type="submit"
            disabled={busy || !chosen}
          >
            Send invitation
          </button>
        </form>
      ) : null}
      {page?.nextCursor && query ? (
        <button
          className="hooma-outline-control hooma-action"
          type="button"
          onClick={() => search(query.search, page.nextCursor ?? undefined)}
        >
          More teams
        </button>
      ) : null}
    </section>
  );
}
