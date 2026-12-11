import { useEffect, useMemo, useState } from "react";
import type { TeamGameSide } from "@hooma/contracts/team-games";
import type { TeamRosterPlayer } from "../api";
import { useHoomaFrontend } from "../context";
import { createTeamGameApi, type TeamGameParticipantView } from "./team-game-api";
import { createTeamGameGuestApi, type TeamGameGuestInvite } from "./team-game-guest-api";

const nameOf = (participant: TeamGameParticipantView) =>
  participant.user.presentation?.displayName ?? participant.user.presentation?.username ?? "Player";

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
  const { api: frontendApi, transport, protectedError } = useHoomaFrontend();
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
      setError(protectedError(reason, "Unable to change the squad"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="team-matchday" aria-label={`${side} squad`}>
      <h4>Squad</h4>
      <ul className="team-matchday__squad">
        {participants.map((participant) => (
          <li key={participant.id}>
            <span>
              {nameOf(participant)}
              {participant.source === "GUEST" ? " · guest" : ""}
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label={`Remove ${nameOf(participant)} from the squad`}
              onClick={() =>
                void run(() => api.removeParticipant(gameId, side, participant.user.id))
              }
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {addable.length ? (
        <div className="team-matchday__actions">
          <label>
            Add player
            <select value={selected} onChange={(event) => setSelected(event.target.value)}>
              <option value="">Choose player</option>
              {addable.map((player) => (
                <option key={player.userId} value={player.userId}>
                  {player.user.presentation?.displayName ?? "Player"}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy || !selected}
            onClick={() => void run(() => api.addParticipant(gameId, side, selected))}
          >
            Add to squad
          </button>
        </div>
      ) : null}
      <div className="team-matchday__actions">
        <label>
          Invite guest by username
          <input value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>
        <button
          type="button"
          disabled={busy || !username.trim()}
          onClick={() => void run(() => guestApi.invite(gameId, side, username.trim()))}
        >
          Invite guest
        </button>
      </div>
      {pending.length ? (
        <ul className="team-matchday__squad">
          {pending.map((invite) => (
            <li key={invite.id}>
              <span>{invite.invitedUsername ?? "Player"} · invited</span>
              <button
                type="button"
                disabled={busy}
                aria-label={`Cancel invitation for ${invite.invitedUsername ?? "player"}`}
                onClick={() => void run(() => guestApi.cancel(invite.id))}
              >
                Cancel
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
