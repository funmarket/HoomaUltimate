import { ArrowRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { TeamBadge } from "@hooma/ui/team";
import type { TournamentDetail } from "@hooma/contracts/tournaments";
import type { ManagedTeam, PublicTeamList } from "../api";
import { useHoomaFrontend } from "../context";
import { useTeamsText } from "../teams/use-teams-text";
import { TournamentEnterTeam } from "./TournamentEnterTeam";
import { TournamentField } from "./TournamentField";
import { TournamentInviteForm } from "./TournamentInviteForm";
import type { createTournamentsApi } from "./api";

type Api = ReturnType<typeof createTournamentsApi>;
type Run = (action: () => Promise<unknown>, done: string) => Promise<boolean>;

const ENTRY_STATUS = {
  PENDING: "entryPending",
  ACCEPTED: "entryAccepted",
  REJECTED: "entryRejected",
  WITHDRAWN: "entryWithdrawn",
} as const;

/** Registration and the entry list. The places, inviting and entering show only while registration is open. */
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
  const t = useTeamsText();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search}${location.hash}`;
  const accountHref = useHoomaFrontend().authenticationHref(returnTo);
  const open = detail.status === "REGISTRATION_OPEN";
  const entered = new Set(detail.entries.flatMap((entry) => (entry.team ? [entry.team.id] : [])));

  const focused = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const target = focused.current;
    if (!target || !focusEntryId) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center" });
  }, [focusEntryId, location.key]);

  return (
    <>
      {open ? <TournamentField detail={detail} /> : null}
      {open && detail.isOrganizer ? (
        <TournamentInviteForm
          excludedTeams={entered}
          busy={busy}
          searchTeams={searchInviteTeams}
          invite={(teamId) => run(() => tournaments.invite(detail.id, teamId), t("invitationSent"))}
        />
      ) : null}
      {open ? (
        <TournamentEnterTeam
          enteredTeams={entered}
          accountHref={accountHref}
          busy={busy}
          loadManagedTeams={loadManagedTeams}
          enter={(teamId) =>
            run(() => tournaments.register(detail.id, teamId), t("entrySentNotice"))
          }
        />
      ) : null}
      {detail.entries.length === 0 && !open ? <p className="muted">{t("entriesEmpty")}</p> : null}
      {detail.entries.length ? (
        <ul className="tournaments-entries">
          {detail.entries.map((entry) => {
            const identity = (
              <>
                <TeamBadge
                  name={entry.team?.name ?? t("unavailableTeam")}
                  src={entry.team?.badgeUrl ?? null}
                  className="tournaments-entry-crest"
                />
                <span className="tournaments-entry-name">
                  <strong dir="auto">{entry.team?.name ?? t("unavailableTeam")}</strong>
                  <span className="tournaments-entry-meta">
                    {entry.seed !== null ? (
                      <>
                        <small>{t("entrySeed", { number: entry.seed })}</small>
                        <span aria-hidden="true">·</span>
                      </>
                    ) : null}
                    <small>
                      {t(
                        entry.status === "INVITED"
                          ? open
                            ? "entryInvited"
                            : "entryInviteClosed"
                          : ENTRY_STATUS[entry.status],
                      )}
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
                      {t("view")} <ArrowRight aria-hidden="true" />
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
                            t("entryAcceptedNotice"),
                          )
                        }
                      >
                        {t("challengeAccept")}
                      </button>
                      <button
                        type="button"
                        className="hooma-outline-control hooma-action hooma-outline-control--danger"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => tournaments.decide(detail.id, entry.id, "REJECTED"),
                            t("entryDeclinedNotice"),
                          )
                        }
                      >
                        {t("challengeDecline")}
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
                            t("invitationAccepted"),
                          )
                        }
                      >
                        {t("invitationAccept")}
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
                            t("invitationDeclined"),
                          )
                        }
                      >
                        {t("invitationDecline")}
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
                      {t("coachingBoard")}
                    </button>
                  ) : null}
                  {entry.canWithdraw ? (
                    <button
                      type="button"
                      className="hooma-outline-control hooma-action"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => tournaments.withdraw(detail.id, entry.id),
                          t("entryWithdrawnNotice"),
                        )
                      }
                    >
                      {t("entryWithdraw")}
                    </button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}
