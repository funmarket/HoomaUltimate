import { playText } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useCallback, useEffect, useState } from "react";
import { HoomaApiError } from "../http";
import { useEventApi } from "./useEventApi";
import type { EventAttendancePlayer, EventAttendanceRoster } from "./api";

function playerName(player: EventAttendancePlayer) {
  return (
    player.presentation?.displayName || player.presentation?.username || playText("hoomaPlayer")
  );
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
export function EventAttendancePanel({
  eventId,
  organizerUserId,
}: {
  readonly eventId: string;
  readonly organizerUserId?: string;
}) {
  const { t } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const [players, setPlayers] = useState<EventAttendanceRoster | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response: unknown = await eventApi.attendance(eventId);
      if (!isRoster(response)) {
        setError(playText("invalidAttendance"));
        return;
      }
      setError("");
      setPlayers(response);
    } catch (reason) {
      if (reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status)) return;
      setError(reason instanceof Error ? reason.message : playText("loadAttendanceError"));
    }
  }, [eventApi, eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(player: EventAttendancePlayer, action: "noShow" | "attended") {
    setPending(player.userId);
    setError("");
    try {
      if (action === "attended") {
        await eventApi.setAttended(eventId, player.userId, player.status !== "ATTENDED");
      } else {
        await eventApi.setNoShow(eventId, player.userId, player.status !== "NO_SHOW");
      }
      await load();
    } catch (reason) {
      setError(
        reason instanceof HoomaApiError && reason.code === "EVENT_ATTENDANCE_CHECKED_IN"
          ? playText("attendanceCheckedIn")
          : reason instanceof Error
            ? reason.message
            : playText("updateAttendanceError"),
      );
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
  const attendedOpen = players.attendedWindow?.open ?? false;
  return (
    <div className="play-attendance" aria-labelledby="play-attendance-title">
      <h3 id="play-attendance-title">{t("attendance")}</h3>
      <p>{t("attendanceWindow")}</p>
      {windowOpen ? null : <p>{t("attendanceClosed")}</p>}
      <ul>
        {players.players.map((player) => (
          <li key={player.userId} data-attendance-status={player.status}>
            <span>{playerName(player)}</span>
            <span>
              {t(
                player.status === "ATTENDED"
                  ? "attended"
                  : player.status === "NO_SHOW"
                    ? "attendanceNoShow"
                    : "attendanceConfirmed",
              )}
              {player.status === "CONFIRMED" && player.reconfirmedAt
                ? ` · ${t("reconfirmed")}`
                : ""}
            </span>
            {player.userId !== organizerUserId && attendedOpen && player.status !== "NO_SHOW" ? (
              <button
                type="button"
                disabled={pending !== null}
                onClick={() => void toggle(player, "attended")}
              >
                {player.status === "ATTENDED" ? t("undoAttended") : t("markAttended")}
              </button>
            ) : null}
            {player.userId !== organizerUserId && windowOpen && player.status !== "ATTENDED" ? (
              <button
                type="button"
                disabled={pending !== null}
                onClick={() => void toggle(player, "noShow")}
              >
                {player.status === "NO_SHOW" ? t("undoNoShow") : t("markNoShow")}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
