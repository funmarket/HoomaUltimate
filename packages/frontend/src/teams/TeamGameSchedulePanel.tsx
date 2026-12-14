import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { TeamGameSide } from "@hooma/contracts/team-games";
import { useHoomaFrontend } from "../context";
import {
  createTeamGameApi,
  type TeamGameScheduleProposal,
  type TeamGameTactics,
} from "./team-game-api";
import { friendlyDate } from "./team-format";

/** Mutual kickoff proposals. A manager proposes for their side; the other side accepts or declines. */
export function TeamGameSchedulePanel({
  gameId,
  tactics,
  onConfirmed,
}: {
  gameId: string;
  tactics: TeamGameTactics;
  onConfirmed: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [proposals, setProposals] = useState<TeamGameScheduleProposal[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [venueName, setVenueName] = useState("");

  const mySide: TeamGameSide | null = tactics.editable.HOME
    ? "HOME"
    : tactics.editable.AWAY
      ? "AWAY"
      : null;
  const teamOf = (side: TeamGameSide) =>
    side === "HOME" ? tactics.game.homeTeamId : tactics.game.awayTeamId;
  const closed =
    tactics.game.status === "COMPLETED" ||
    tactics.game.status === "CANCELLED" ||
    tactics.game.status === "ABANDONED";

  const load = useCallback(async () => {
    try {
      setProposals((await api.scheduleProposals(gameId)).proposals);
      setError("");
    } catch (reason) {
      setError(protectedError(reason, "Unable to load schedule proposals"));
    }
  }, [api, gameId, protectedError]);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>, confirmed = false) {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
      if (confirmed) onConfirmed();
    } catch (reason) {
      setError(protectedError(reason, "Unable to update the schedule"));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mySide || !startsAt || !endsAt) return;
    void run(async () => {
      await api.propose(gameId, {
        side: mySide,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        venueName: venueName.trim() || null,
      });
      setVenueName("");
    });
  }

  const pending = proposals?.find((proposal) => proposal.status === "PENDING") ?? null;
  const pendingIsMine = pending
    ? mySide !== null && pending.proposedByTeamId === teamOf(mySide)
    : false;
  const canAnswer = pending && !pendingIsMine && mySide !== null && !closed;
  return (
    <section className="team-matchday" aria-label="Match schedule">
      <h3>Schedule</h3>
      {!proposals && !error ? <p className="status">Loading schedule…</p> : null}
      {pending ? (
        <div className="team-matchday__proposal">
          <p>
            <strong>{pendingIsMine ? "Your proposal" : "Proposal from the other side"}</strong>
            <br />
            {friendlyDate(pending.startsAt)} – {friendlyDate(pending.endsAt)}
            {pending.venueName ? ` · ${pending.venueName}` : ""}
          </p>
          <div className="team-matchday__actions">
            {pendingIsMine ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(() => api.respondToProposal(gameId, pending.id, "withdraw"))
                }
              >
                Withdraw
              </button>
            ) : null}
            {canAnswer ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(() => api.respondToProposal(gameId, pending.id, "accept"), true)
                  }
                >
                  Accept kickoff
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(() => api.respondToProposal(gameId, pending.id, "decline"))
                  }
                >
                  Decline
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : proposals ? (
        <p className="muted">No open proposal.</p>
      ) : null}
      {mySide && !closed ? (
        <form className="team-match__form" onSubmit={submit}>
          <label>
            Kickoff
            <input
              type="datetime-local"
              required
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
            />
          </label>
          <label>
            Finish
            <input
              type="datetime-local"
              required
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
            />
          </label>
          <label>
            Venue (optional)
            <input
              type="text"
              maxLength={120}
              value={venueName}
              onChange={(event) => setVenueName(event.target.value)}
            />
          </label>
          <button type="submit" disabled={busy || !startsAt || !endsAt}>
            {pending ? "Replace proposal" : "Propose kickoff"}
          </button>
        </form>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
