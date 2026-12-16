import type { TeamLineupView, TeamRosterPlayer } from "../api";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { useTeamsText } from "./use-teams-text";
import "./TeamLineupPitch.css";

type TeamLineupPitchProps = {
  readonly teamName: string;
  readonly lineup: TeamLineupView | null;
  readonly roster?: readonly TeamRosterPlayer[];
  readonly t?: ReturnType<typeof useTeamsText>;
};

export function TeamLineupPitch({ teamName, lineup, roster = [], t }: TeamLineupPitchProps) {
  const { transport } = useHoomaFrontend();
  const rosterByTeamPlayerId = new Map(roster.map((player) => [player.id, player]));
  const slots = lineup?.slots ?? [];
  const starterCount = slots.filter((slot) => slot.teamPlayerId && slot.isStarter).length;
  const statusLabel = lineup?.published
    ? (t?.("published") ?? "Published")
    : lineup
      ? starterCount > 0
        ? (t?.("starters", { count: starterCount }) ?? `${starterCount} starters`)
        : (t?.("draft") ?? "Draft")
      : (t?.("awaitingLineup") ?? "Awaiting lineup");

  return (
    <section
      className="team-lineup-pitch"
      aria-label={t?.("lineupName", { team: teamName }) ?? `${teamName} lineup`}
    >
      <header className="team-lineup-header">
        <div className="team-lineup-identity">
          <span className="team-lineup-kicker">{t?.("matchday") ?? "Matchday XI"}</span>
          <strong>{teamName}</strong>
        </div>
        <div className="team-lineup-status">
          <span className={lineup?.published ? "is-published" : "is-pending"}>{statusLabel}</span>
          <b>{lineup?.formation ?? t?.("unpublished") ?? "Unpublished"}</b>
        </div>
      </header>

      <div className="team-lineup-field">
        {slots.map((slot) => {
          const unavailable = t?.("unavailablePlayer") ?? "Unavailable player";
          const isEmptySlot = slot.teamPlayerId === null;
          const rosterPlayer = slot.teamPlayerId
            ? rosterByTeamPlayerId.get(slot.teamPlayerId)
            : undefined;
          const isUnresolvedSlot = Boolean(slot.teamPlayerId) && !rosterPlayer;
          const displayName =
            rosterPlayer?.user.presentation?.displayName ??
            rosterPlayer?.user.presentation?.username ??
            null;
          const photoUrl = rosterPlayer?.user.presentation?.photoUrl ?? null;
          const playerStateClass = isUnresolvedSlot
            ? " team-lineup-player--unresolved"
            : isEmptySlot
              ? " team-lineup-player--empty"
              : " team-lineup-player--assigned";
          const title = isUnresolvedSlot
            ? `${unavailable} - ${slot.position}`
            : displayName
              ? `${displayName} - ${slot.position}`
              : (t?.("openSlot", { position: slot.position }) ?? `Open ${slot.position} slot`);

          return (
            <span
              key={slot.id ?? `${slot.position}-${slot.sortOrder}`}
              className={`team-lineup-player${playerStateClass}`}
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
              title={title}
            >
              <span className="team-lineup-avatar">
                {isUnresolvedSlot ? (
                  <b aria-hidden="true">!</b>
                ) : photoUrl ? (
                  <img
                    src={resolveCanonicalUserPhotoUrl(photoUrl, transport.baseUrl) ?? undefined}
                    alt=""
                  />
                ) : (
                  <b>{slot.sortOrder + 1}</b>
                )}
              </span>
              <span className="team-lineup-nameplate">
                {isUnresolvedSlot ? <small>{unavailable}</small> : null}
                {!isEmptySlot && !isUnresolvedSlot && displayName ? (
                  <small>{displayName}</small>
                ) : null}
                <em>{slot.position}</em>
              </span>
            </span>
          );
        })}

        {!slots.length ? (
          <div className="team-lineup-empty">
            <span className="team-lineup-empty-mark">XI</span>
            <strong>{t?.("lineupEmpty") ?? "Lineup not published."}</strong>
            <small>
              {t?.("lineupStaff") ??
                "Authorized Team staff can publish starters from the Coach Control Room."}
            </small>
          </div>
        ) : null}
      </div>
    </section>
  );
}
