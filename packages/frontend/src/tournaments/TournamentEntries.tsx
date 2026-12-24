import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { TeamBadge } from "@hooma/ui/team";
import type { TournamentDetail } from "@hooma/contracts/tournaments";
import type { ManagedTeam, PublicTeamList } from "../api";
import { useHoomaFrontend } from "../context";
import { isSignedOut } from "../http";
import { TournamentInviteForm } from "./TournamentInviteForm";
import type { createTournamentsApi } from "./api";

type Api = ReturnType<typeof createTournamentsApi>;
type Run = (action: () => Promise<unknown>, done: string) => Promise<boolean>;

const UNAVAILABLE = "Unavailable team";

/** Registration and the entry list. Entering needs the viewer's managed Teams, so they are read only while it can apply. */
export function TournamentEntries({
  detail,
  tournaments,
  loadManagedTeams,
  searchInviteTeams,
  focusEntryId,
  busy,
  run,
}: {
  detail: TournamentDetail;
  tournaments: Api;
  loadManagedTeams: () => Promise<ManagedTeam[]>;
  searchInviteTeams: (search: string, cursor?: string) => Promise<PublicTeamList>;
  focusEntryId: string | null;
  busy: boolean;
  run: Run;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search}${location.hash}`;
  const accountHref = useHoomaFrontend().authenticationHref(returnTo);
  const open = detail.status === "REGISTRATION_OPEN";
  const [managed, setManaged] = useState<ManagedTeam[]>([]);
  const [managedStatus, setManagedStatus] = useState<"loading" | "ready" | "guest" | "error">(
    "loading",
  );
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [teamId, setTeamId] = useState("");

  useEffect(() => {
    if (!open) return;
    let current = true;
    setManagedStatus("loading");
    loadManagedTeams().then(
      (teams) => {
        if (!current) return;
        setManaged(teams);
        setManagedStatus("ready");
      },
      (reason) => {
        if (!current) return;
        setManaged([]);
        setManagedStatus(isSignedOut(reason) ? "guest" : "error");
      },
    );
    return () => {
      current = false;
    };
  }, [open, loadManagedTeams, loadAttempt]);

  const entered = new Set(detail.entries.flatMap((entry) => (entry.team ? [entry.team.id] : [])));
  const enterable = managed.filter((team) => !entered.has(team.id));
  // A Team that has just entered leaves the list, so a remembered choice must not outlive it.
  const choice = enterable.some((team) => team.id === teamId) ? teamId : "";

  const focused = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const target = focused.current;
    if (!target || !focusEntryId) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center" });
  }, [focusEntryId, location.key]);

  return (
    <>
      {open && detail.isOrganizer ? (
        <TournamentInviteForm
          excludedTeams={entered}
          busy={busy}
          searchTeams={searchInviteTeams}
          invite={(teamId) =>
            run(
              () => tournaments.invite(detail.id, teamId),
              "Invitation sent. The team must accept to enter.",
            )
          }
        />
      ) : null}
      {open && managedStatus === "loading" ? <p role="status">Loading your teams…</p> : null}
      {open && managedStatus === "guest" && accountHref ? (
        <a
          className="hooma-outline-control hooma-action hooma-outline-control--primary"
          href={accountHref}
        >
          Create an account to enter a team
        </a>
      ) : null}
      {open && managedStatus === "error" ? (
        <div className="panel" role="alert">
          <p>Could not load your teams. Try again to request entry.</p>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Retry
          </button>
        </div>
      ) : null}
      {open && managedStatus === "ready" && enterable.length === 0 ? (
        <p className="muted">No additional managed teams available to enter.</p>
      ) : null}
      {open && managedStatus === "ready" && enterable.length > 0 ? (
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
        {detail.entries.map((entry) => {
          const identity = (
            <>
              <TeamBadge
                name={entry.team?.name ?? UNAVAILABLE}
                src={entry.team?.badgeUrl ?? null}
                className="tournaments-entry-crest"
              />
              <span className="tournaments-entry-name">
                <strong dir="auto">{entry.team?.name ?? UNAVAILABLE}</strong>
                <span className="tournaments-entry-meta">
                  {entry.seed !== null ? (
                    <>
                      <small>Seed #{entry.seed}</small>
                      <span aria-hidden="true">·</span>
                    </>
                  ) : null}
                  <small>
                    {entry.status === "INVITED"
                      ? open
                        ? "Invited · awaiting team response"
                        : "Invitation closed"
                      : entry.status.toLowerCase()}
                  </small>
                </span>
              </span>
            </>
          );
          return (
            <li
              key={entry.id}
              ref={entry.id === focusEntryId ? focused : undefined}
              tabIndex={entry.id === focusEntryId ? -1 : undefined}
            >
              {entry.team?.badgeUrl ? (
                <img
                  key={entry.team.badgeUrl}
                  className="tournaments-entry-crest-wash"
                  src={entry.team.badgeUrl}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
              ) : null}
              {entry.team ? (
                <Link
                  to={`/teams/${encodeURIComponent(entry.team.id)}`}
                  state={{ returnTo, returnState: { tab: "teams" } }}
                  className="tournaments-entry-identity"
                >
                  {identity}
                  <span className="hooma-touch-action hooma-touch-action--metallic hooma-touch-action--cue tournaments-entry-view">
                    View team <ArrowRight aria-hidden="true" />
                  </span>
                </Link>
              ) : (
                <div className="tournaments-entry-identity">{identity}</div>
              )}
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
                {entry.status === "INVITED" && open && entry.invitationRevision !== undefined ? (
                  <>
                    <button
                      type="button"
                      className="hooma-outline-control hooma-action hooma-outline-control--primary"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            tournaments.respondToInvitation(detail.id, entry.id, {
                              decision: "ACCEPTED",
                              expectedRevision: entry.invitationRevision!,
                            }),
                          "Invitation accepted. Your team is entered.",
                        )
                      }
                    >
                      Accept invitation
                    </button>
                    <button
                      type="button"
                      className="hooma-outline-control hooma-action hooma-outline-control--danger"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            tournaments.respondToInvitation(detail.id, entry.id, {
                              decision: "REJECTED",
                              expectedRevision: entry.invitationRevision!,
                            }),
                          "Invitation declined.",
                        )
                      }
                    >
                      Decline invitation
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
          );
        })}
      </ul>
    </>
  );
}
