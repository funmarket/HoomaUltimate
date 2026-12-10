import { useCallback, useEffect, useState } from "react";
import { HoomaApiError } from "../http";
import { useEventApi } from "./useEventApi";
import type { PreviousPlayerForInvite } from "./api";

function playerName(player: PreviousPlayerForInvite) {
  return player.presentation?.displayName || player.presentation?.username || "HOOMA player";
}

/** Organiser: invite players from your earlier games. An invitation never enrolls anyone; they accept or decline. */
export function EventPreviousPlayersPanel({ eventId }: { readonly eventId: string }) {
  const eventApi = useEventApi();
  const [players, setPlayers] = useState<PreviousPlayerForInvite[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await eventApi.previousPlayers(eventId);
      setError("");
      setPlayers(Array.isArray(response?.players) ? response.players : []);
    } catch (reason) {
      if (reason instanceof HoomaApiError && [401, 403, 404, 409].includes(reason.status)) return;
      setError(reason instanceof Error ? reason.message : "Unable to load earlier players");
    }
  }, [eventApi, eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function invite(player: PreviousPlayerForInvite) {
    setPending(player.userId);
    setError("");
    try {
      await eventApi.invitePreviousPlayer(eventId, player.userId);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to send the invitation");
    } finally {
      setPending(null);
    }
  }

  if (!players) return error ? <p className="error">{error}</p> : null;
  if (players.length === 0) return null;
  return (
    <div
      className="play-attendance play-previous-players"
      aria-labelledby="play-previous-players-title"
    >
      <h3 id="play-previous-players-title">Invite players from your earlier games</h3>
      <p>They get an invitation and choose whether to join; nobody is added automatically.</p>
      <ul>
        {players.map((player) => (
          <li key={player.userId}>
            <span>{playerName(player)}</span>
            <span>
              {player.gamesTogether === 1
                ? "1 game together"
                : `${player.gamesTogether} games together`}
            </span>
            <button type="button" disabled={pending !== null} onClick={() => void invite(player)}>
              {pending === player.userId ? "Inviting…" : "Invite"}
            </button>
          </li>
        ))}
      </ul>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
