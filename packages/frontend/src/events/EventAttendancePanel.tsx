import { useCallback, useEffect, useState } from "react";
import { HoomaApiError } from "../http";
import { useEventApi } from "./useEventApi";
import type { EventAttendancePlayer, EventAttendanceRoster } from "./api";

const labels: Record<EventAttendancePlayer["status"], string> = {
  CONFIRMED: "Confirmed",
  ATTENDED: "Attended",
  NO_SHOW: "No-show",
};

function playerName(player: EventAttendancePlayer) {
  return player.presentation?.displayName || player.presentation?.username || "HOOMA player";
}

function isRoster(value: unknown): value is EventAttendanceRoster {
  const roster = value as Partial<EventAttendanceRoster> | null;
  return (
    typeof roster === "object" &&
    roster !== null &&
    Array.isArray(roster.players) &&
    typeof roster.window === "object" &&
    roster.window !== null &&
    typeof roster.window.open === "boolean"
  );
}

/** Organiser attendance: mark a confirmed player as a no-show, or undo it, within the Events-owned window. */
export function EventAttendancePanel({ eventId }: { readonly eventId: string }) {
  const eventApi = useEventApi();
  const [players, setPlayers] = useState<EventAttendanceRoster | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response: unknown = await eventApi.attendance(eventId);
      if (!isRoster(response)) {
        setError("Attendance could not be loaded");
        return;
      }
      setError("");
      setPlayers(response);
    } catch (reason) {
      if (reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status)) return;
      setError(reason instanceof Error ? reason.message : "Unable to load attendance");
    }
  }, [eventApi, eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(player: EventAttendancePlayer) {
    setPending(player.userId);
    setError("");
    try {
      await eventApi.setNoShow(eventId, player.userId, player.status !== "NO_SHOW");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update attendance");
    } finally {
      setPending(null);
    }
  }

  if (!players)
    return error ? (
      <div className="play-attendance">
        <p className="error">{error}</p>
      </div>
    ) : null;
  if (players.players.length === 0) return null;
  const windowOpen = players.window.open;
  return (
    <div className="play-attendance" aria-labelledby="play-attendance-title">
      <h3 id="play-attendance-title">Attendance</h3>
      <p>Mark players who did not show up, from the end of the game for 24 hours.</p>
      {windowOpen ? null : <p>Attendance marking is not open right now.</p>}
      <ul>
        {players.players.map((player) => (
          <li key={player.userId} data-attendance-status={player.status}>
            <span>{playerName(player)}</span>
            <span>
              {labels[player.status]}
              {player.status === "CONFIRMED" && player.reconfirmedAt ? " · Reconfirmed" : ""}
            </span>
            {windowOpen && player.status !== "ATTENDED" ? (
              <button type="button" disabled={pending !== null} onClick={() => void toggle(player)}>
                {player.status === "NO_SHOW" ? "Undo no-show" : "Mark no-show"}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
