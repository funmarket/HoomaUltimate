import { useCallback, useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createTeamGameApi, type TeamGameAttendance } from "./team-game-api";
import { friendlyDate } from "./team-format";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

/** Squad check-in on the shared matchday timing; the server decides who may check in and when. */
export function TeamGameCheckInCard({ gameId, confirmed }: { gameId: string; confirmed: boolean }) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [attendance, setAttendance] = useState<TeamGameAttendance | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setAttendance(await api.attendance(gameId));
      setError("");
    } catch (reason) {
      setError(failure(reason, "gameLoadFailed"));
    }
  }, [api, gameId, failure]);
  useEffect(() => {
    void load();
  }, [load]);

  async function checkIn() {
    setBusy(true);
    setError("");
    try {
      await api.checkIn(gameId);
      await load();
    } catch (reason) {
      setError(failure(reason, "gameActionFailed"));
    } finally {
      setBusy(false);
    }
  }

  const state = !attendance
    ? t("loading")
    : attendance.checkedIn
      ? t("gameCheckedIn")
      : !attendance.eligible
        ? t("gameCheckInSquadOnly")
        : attendance.open
          ? t("gameCheckInOpen")
          : attendance.opensAt
            ? t("gameCheckInOpens", { date: friendlyDate(attendance.opensAt) })
            : t("gameCheckInClosed");
  return (
    <section className="team-game__panel" aria-label={t("gameCheckIn")}>
      <header className="team-game__panel-head">
        <h3>{t("gameCheckIn")}</h3>
        {confirmed && attendance ? (
          <span>{t("gameCheckedInCount", { count: attendance.checkedInUserIds.length })}</span>
        ) : null}
      </header>
      {!confirmed ? (
        <p>{t("gameCheckInWaits")}</p>
      ) : (
        <>
          {attendance || !error ? <p>{state}</p> : null}
          {attendance?.eligible && attendance.open && !attendance.checkedIn ? (
            <button
              type="button"
              className="hooma-solid-action"
              disabled={busy}
              onClick={() => void checkIn()}
            >
              {busy ? t("gameCheckingIn") : t("gameCheckInAction")}
            </button>
          ) : null}
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
