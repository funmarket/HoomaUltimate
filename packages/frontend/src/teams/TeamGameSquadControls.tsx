import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { TeamGameSide } from "@hooma/contracts/team-games";
import type { TeamRosterPlayer } from "../api";
import { useHoomaFrontend } from "../context";
import { PlayerPortrait } from "../formation/PlayerPortrait";
import { createTeamGameApi, type TeamGameParticipantView } from "./team-game-api";
import { createTeamGameGuestApi, type TeamGameGuestInvite } from "./team-game-guest-api";
import { participantName } from "./team-game-lineup";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

/** Add or remove players of one side's squad. A starter is replaced in the formation before removal. */
export function TeamGameSquadControls({
  gameId,
  side,
  teamId,
  participants,
  onChanged,
}: {
  gameId: string;
  side: TeamGameSide;
  teamId: string;
  participants: TeamGameParticipantView[];
  onChanged: () => void;
}) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { api: frontendApi, transport } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const guestApi = useMemo(() => createTeamGameGuestApi(transport), [transport]);
  const [pending, setPending] = useState<TeamGameGuestInvite[]>([]);
  const [username, setUsername] = useState("");
  const [roster, setRoster] = useState<TeamRosterPlayer[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void frontendApi.teams
      .controlDetail(teamId)
      .then((team) => active && setRoster(team.players ?? []))
      .catch(() => active && setRoster([]));
    return () => {
      active = false;
    };
  }, [frontendApi, teamId]);

  useEffect(() => {
    let active = true;
    void guestApi
      .forSide(gameId, side)
      .then((invites) => active && setPending(invites))
      .catch(() => active && setPending([]));
    return () => {
      active = false;
    };
  }, [guestApi, gameId, side, participants]);

  const inSquad = new Set(participants.map((participant) => participant.user.id));
  const addable = roster.filter((player) => !inSquad.has(player.userId));

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      setSelected("");
      setUsername("");
      onChanged();
    } catch (reason) {
      setError(failure(reason, "gameActionFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="team-game__panel" aria-label={t("gameSquad")}>
      <h4>{t("gameSquad")}</h4>
      <ul className="team-game__players">
        {participants.map((participant) => {
          const name = participantName(participant, t("hoomaPlayer"));
          return (
            <PlayerRow
              key={participant.id}
              name={name}
              photoUrl={participant.user.presentation?.photoUrl}
              note={participant.source === "GUEST" ? t("gameGuest") : null}
            >
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                disabled={busy}
                aria-label={t("gameRemoveNamed", { player: name })}
                onClick={() =>
                  void run(() => api.removeParticipant(gameId, side, participant.user.id))
                }
              >
                {t("gameRemove")}
              </button>
            </PlayerRow>
          );
        })}
        {pending.map((invite) => {
          const name = invite.invitedUsername ?? t("hoomaPlayer");
          return (
            <PlayerRow key={invite.id} name={name} note={t("gameInvited")}>
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                disabled={busy}
                aria-label={t("gameCancelInviteNamed", { player: name })}
                onClick={() => void run(() => guestApi.cancel(invite.id))}
              >
                {t("challengeCancel")}
              </button>
            </PlayerRow>
          );
        })}
      </ul>
      {addable.length ? (
        <div>
          <label className="team-game__label" htmlFor={`${side}-add-player`}>
            {t("gameAddPlayer")}
          </label>
          <div className="team-game__row">
            <select
              id={`${side}-add-player`}
              className="team-game__field"
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">{t("gameChoosePlayer")}</option>
              {addable.map((player) => (
                <option key={player.userId} value={player.userId}>
                  {player.user.presentation?.displayName ?? t("hoomaPlayer")}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="hooma-solid-action"
              disabled={busy || !selected}
              onClick={() => void run(() => api.addParticipant(gameId, side, selected))}
            >
              {t("gameAddToSquad")}
            </button>
          </div>
        </div>
      ) : null}
      <div>
        <label className="team-game__label" htmlFor={`${side}-invite-guest`}>
          {t("gameInviteGuestLabel")}
        </label>
        <div className="team-game__row">
          <input
            id={`${side}-invite-guest`}
            className="team-game__field"
            autoCapitalize="none"
            autoComplete="off"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <button
            type="button"
            className="hooma-solid-action"
            disabled={busy || !username.trim()}
            onClick={() => void run(() => guestApi.invite(gameId, side, username.trim()))}
          >
            {t("gameInviteGuest")}
          </button>
        </div>
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/** One squad member or open invitation, with the single action that fits. */
function PlayerRow({
  name,
  photoUrl,
  note,
  children,
}: {
  readonly name: string;
  readonly photoUrl?: string | null | undefined;
  readonly note: string | null;
  readonly children: ReactNode;
}) {
  return (
    <li>
      <span className="team-game__portrait" aria-hidden="true">
        <PlayerPortrait player={{ name, photoUrl }} />
      </span>
      <span className="team-game__player">
        <strong dir="auto">{name}</strong>
        {note ? <small>{note}</small> : null}
      </span>
      {children}
    </li>
  );
}
