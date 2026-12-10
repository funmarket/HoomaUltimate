import { useCallback, useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createTeamGameApi, type TeamGameAttendance } from "./team-game-api";
import { friendlyDate } from "./team-format";

/** Squad check-in on the shared matchday timing; the server decides who may check in and when. */
export function TeamGameCheckInCard({ gameId, confirmed }: { gameId: string; confirmed: boolean }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [attendance, setAttendance] = useState<TeamGameAttendance | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setAttendance(await api.attendance(gameId));
      setError("");
    } catch (reason) {
      setError(protectedError(reason, "Unable to load check-in"));
    }
  }, [api, gameId, protectedError]);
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
      setError(protectedError(reason, "Unable to check in"));
    } finally {
      setBusy(false);
    }
  }

  if (!confirmed)
    return (
      <section className="team-matchday" aria-label="Check-in">
        <h3>Check-in</h3>
        <p className="muted">Check-in opens once the kickoff is confirmed.</p>
      </section>
    );
  return (
    <section className="team-matchday" aria-label="Check-in">
      <h3>Check-in</h3>
      {attendance ? (
        <>
          <p>
            {attendance.checkedIn
              ? "You are checked in."
              : !attendance.eligible
                ? "Only squad players check in."
                : attendance.open
                  ? "Check-in is open."
                  : attendance.opensAt
                    ? `Check-in opens ${friendlyDate(attendance.opensAt)}.`
                    : "Check-in is closed."}
          </p>
          <p className="muted">{attendance.checkedInUserIds.length} checked in</p>
          {attendance.eligible && attendance.open && !attendance.checkedIn ? (
            <button type="button" disabled={busy} onClick={() => void checkIn()}>
              {busy ? "Checking in…" : "Check in"}
            </button>
          ) : null}
        </>
      ) : error ? null : (
        <p className="status">Loading check-in…</p>
      )}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
