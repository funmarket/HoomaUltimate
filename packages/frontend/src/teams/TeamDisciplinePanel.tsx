import { useCallback, useEffect, useMemo, useState } from "react";
import type { TeamRosterPlayer } from "../api";
import { HoomaApiError } from "../api";
import { useHoomaFrontend } from "../context";
import { createTeamDisciplineApi, type TeamDisciplineCard } from "./team-discipline-api";
import { friendlyDate } from "./team-format";

/**
 * Team cards. The Coach issues Yellow Cards and corrects history; a player sees their own cards.
 * A Red Card suspends the Team Room only: it never limits squads, matches, check-in or other HOOMA areas.
 */
export function TeamDisciplinePanel({
  teamId,
  players,
}: {
  teamId: string;
  players: readonly TeamRosterPlayer[];
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamDisciplineApi(transport), [transport]);
  const [cards, setCards] = useState<TeamDisciplineCard[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const nameOf = (userId: string) =>
    players.find((player) => player.userId === userId)?.user.presentation?.displayName ?? "Player";

  const load = useCallback(async () => {
    try {
      setCards((await api.history(teamId)).cards);
      setError("");
    } catch (failure) {
      if (failure instanceof HoomaApiError && failure.status === 404) setCards([]);
      else setError(protectedError(failure, "Unable to load Team cards"));
    }
  }, [api, teamId, protectedError]);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>, done?: () => void) {
    setBusy(true);
    setError("");
    try {
      await action();
      done?.();
      await load();
    } catch (failure) {
      setError(protectedError(failure, "Unable to update Team cards"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel team-matchday" aria-label="Team cards">
      <p className="eyebrow">DISCIPLINE</p>
      <h3>Team cards</h3>
      <p className="muted">
        Two Yellow Cards in this Team bring a Red Card and a three-day Team Room suspension.
      </p>
      {cards === null && !error ? <p className="status">Loading cards…</p> : null}
      {cards && !cards.length ? <p className="muted">No cards.</p> : null}
      <ul className="team-matchday__squad">
        {(cards ?? []).map((card) => (
          <li key={card.id} data-voided={card.voidedAt ? "true" : "false"}>
            <span>
              <strong>{card.kind === "RED" ? "Red" : "Yellow"}</strong> · {nameOf(card.userId)} ·{" "}
              {friendlyDate(card.createdAt)}
              {card.kind === "RED" && card.suspendedUntil
                ? ` · Team Room suspended until ${friendlyDate(card.suspendedUntil)}`
                : ""}
              <br />
              {card.reason}
              {card.voidedAt ? ` · voided: ${card.voidReason ?? ""}` : ""}
            </span>
            {!card.voidedAt ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const why = window.prompt("Why is this card being voided?")?.trim();
                  if (why) void run(() => api.voidCard(teamId, card.id, why));
                }}
              >
                Void
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {players.length ? (
        <form
          className="team-match__form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!target || !reason.trim()) return;
            void run(
              () => api.issueYellow(teamId, target, reason.trim()),
              () => setReason(""),
            );
          }}
        >
          <label>
            Player
            <select value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value="">Choose player</option>
              {players.map((player) => (
                <option key={player.userId} value={player.userId}>
                  {player.user.presentation?.displayName ?? "Player"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Reason
            <input
              type="text"
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button type="submit" disabled={busy || !target || !reason.trim()}>
            Issue Yellow Card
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
