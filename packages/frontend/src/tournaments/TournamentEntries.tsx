import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { TeamBadge } from "@hooma/ui/team";
import type { TournamentDetail } from "@hooma/contracts/tournaments";
import type { ManagedTeam } from "../api";
import type { createTournamentsApi } from "./api";

type Api = ReturnType<typeof createTournamentsApi>;
type Run = (action: () => Promise<unknown>, done: string) => Promise<boolean>;

const UNAVAILABLE = "Unavailable team";

/** Registration and the entry list. Entering needs the viewer's managed Teams, so they are read only while it can apply. */
export function TournamentEntries({
  detail,
  tournaments,
  loadManagedTeams,
  busy,
  run,
}: {
  detail: TournamentDetail;
  tournaments: Api;
  loadManagedTeams: () => Promise<ManagedTeam[]>;
  busy: boolean;
  run: Run;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search}${location.hash}`;
  const open = detail.status === "REGISTRATION_OPEN";
  const [managed, setManaged] = useState<ManagedTeam[]>([]);
  const [teamId, setTeamId] = useState("");

  useEffect(() => {
    if (!open) return;
    let current = true;
    loadManagedTeams().then(
      (teams) => current && setManaged(teams),
      () => current && setManaged([]),
    );
    return () => {
      current = false;
    };
  }, [open, loadManagedTeams]);

  const entered = new Set(detail.entries.flatMap((entry) => (entry.team ? [entry.team.id] : [])));
  const enterable = managed.filter((team) => !entered.has(team.id));
  // A Team that has just entered leaves the list, so a remembered choice must not outlive it.
  const choice = enterable.some((team) => team.id === teamId) ? teamId : "";

  return (
    <>
      {open && enterable.length > 0 ? (
        <form
          className="panel tournaments-form"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              () => tournaments.register(detail.id, choice),
              "Entry requested. The organizer will decide.",
            ).then((ok) => ok && setTeamId(""));
          }}
        >
          <label className="hooma-field">
            <span>Enter a team you manage</span>
            <select value={choice} required onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Choose a team</option>
              {enterable.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="hooma-outline-control hooma-action hooma-outline-control--primary"
            type="submit"
            disabled={busy || !choice}
          >
            Request entry
          </button>
        </form>
      ) : null}
      {detail.entries.length === 0 ? <p className="muted">No teams yet.</p> : null}
      <ul className="tournaments-entries">
        {detail.entries.map((entry) => (
          <li key={entry.id} className="panel">
            {entry.team ? (
              <Link
                to={`/teams/${encodeURIComponent(entry.team.id)}`}
                state={{ returnTo, returnState: { tab: "teams" } }}
                aria-label={`Open ${entry.team.name} team`}
                className="tournaments-entry-crest-link"
              >
                <TeamBadge
                  name={entry.team.name}
                  src={entry.team.badgeUrl}
                  className="tournaments-entry-crest"
                />
              </Link>
            ) : (
              <TeamBadge name={UNAVAILABLE} src={null} className="tournaments-entry-crest" />
            )}
            <span className="tournaments-entry-name">
              {entry.team ? (
                <Link
                  to={`/teams/${encodeURIComponent(entry.team.id)}`}
                  state={{ returnTo, returnState: { tab: "teams" } }}
                >
                  {entry.seed ? `${entry.seed}. ` : ""}
                  {entry.team.name}
                </Link>
              ) : (
                <>
                  {entry.seed ? `${entry.seed}. ` : ""}
                  {UNAVAILABLE}
                </>
              )}
              {entry.status === "ACCEPTED" ? null : (
                <small className="muted"> · {entry.status.toLowerCase()}</small>
              )}
            </span>
            <span className="tournaments-actions">
              {detail.isOrganizer && entry.status === "PENDING" && open ? (
                <>
                  <button
                    type="button"
                    className="hooma-outline-control hooma-action hooma-outline-control--primary"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => tournaments.decide(detail.id, entry.id, "ACCEPTED"),
                        "Team accepted.",
                      )
                    }
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="hooma-outline-control hooma-action hooma-outline-control--danger"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => tournaments.decide(detail.id, entry.id, "REJECTED"),
                        "Entry declined.",
                      )
                    }
                  >
                    Decline
                  </button>
                </>
              ) : null}
              {entry.canCoach ? (
                <button
                  type="button"
                  className="hooma-outline-control hooma-action"
                  onClick={() =>
                    navigate(
                      `/tournaments/${encodeURIComponent(detail.id)}/entries/${encodeURIComponent(entry.id)}/coaching`,
                    )
                  }
                >
                  Coaching board
                </button>
              ) : null}
              {entry.canWithdraw ? (
                <button
                  type="button"
                  className="hooma-outline-control hooma-action"
                  disabled={busy}
                  onClick={() =>
                    void run(() => tournaments.withdraw(detail.id, entry.id), "Entry withdrawn.")
                  }
                >
                  Withdraw
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
