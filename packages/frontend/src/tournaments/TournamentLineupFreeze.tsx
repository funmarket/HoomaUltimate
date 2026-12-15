import { useEffect, useState } from "react";

/** The two lineup commands this form uses. Both are real server calls; the form simulates nothing. */
export interface LineupFreezeApi {
  freezeLineup(
    tournamentId: string,
    matchId: string,
    entryId: string,
    input: { starterUserIds: string[]; benchUserIds: string[] },
  ): Promise<void>;
  teamRoster(
    teamId: string,
    signal?: AbortSignal,
  ): Promise<{
    players: { userId: string; user: { presentation: { displayName: string } | null } }[];
  }>;
}

type Slot = "STARTER" | "BENCH";
type Player = { userId: string; name: string };

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * A Team manager's lineup for one fixture side, frozen once before kickoff. Choices come from the Team's own roster.
 * Minimum and maximum sizes are the current contract (at least one starter, at most 40 per side). Minimum lineup policy
 * is still an open owner decision (V6 p.26), so it is not enforced here beyond the contract.
 */
export function TournamentLineupFreeze({
  api,
  tournamentId,
  matchId,
  entryId,
  teamId,
  teamName,
}: {
  api: LineupFreezeApi;
  tournamentId: string;
  matchId: string;
  entryId: string;
  teamId: string;
  teamName: string;
}) {
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [frozen, setFrozen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setPlayers(null);
    setLoadError("");
    api
      .teamRoster(teamId, controller.signal)
      .then((response) =>
        setPlayers(
          response.players.map((player) => ({
            userId: player.userId,
            name: player.user.presentation?.displayName ?? "HOOMA user",
          })),
        ),
      )
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setLoadError(messageOf(caught, "The roster could not be loaded."));
      });
    return () => controller.abort();
  }, [api, teamId]);

  const starters = Object.keys(slots).filter((id) => slots[id] === "STARTER");
  const bench = Object.keys(slots).filter((id) => slots[id] === "BENCH");

  const choose = (userId: string, slot: Slot) =>
    setSlots((current) => {
      const next = { ...current };
      if (next[userId] === slot) delete next[userId];
      else next[userId] = slot;
      return next;
    });

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await api.freezeLineup(tournamentId, matchId, entryId, {
        starterUserIds: starters,
        benchUserIds: bench,
      });
      setFrozen(true);
    } catch (caught) {
      setError(messageOf(caught, "The lineup could not be saved. Try again."));
    } finally {
      setBusy(false);
    }
  };

  if (frozen) {
    return <p className="lineup-freeze__status">{teamName}: lineup saved for this fixture.</p>;
  }

  return (
    <section className="lineup-freeze" aria-label={`Lineup for ${teamName}`}>
      <h4 className="lineup-freeze__title">Lineup · {teamName}</h4>
      {loadError ? (
        <p role="alert" className="lineup-freeze__error">
          {loadError}
        </p>
      ) : players === null ? (
        <p className="lineup-freeze__status">Loading the roster…</p>
      ) : players.length === 0 ? (
        <p className="lineup-freeze__status">This Team has no active players to choose from.</p>
      ) : (
        <ul className="lineup-freeze__list">
          {players.map((player) => {
            const slot = slots[player.userId];
            return (
              <li key={player.userId} className="lineup-freeze__row">
                <span className="lineup-freeze__name">{player.name}</span>
                <button
                  type="button"
                  aria-pressed={slot === "STARTER"}
                  onClick={() => choose(player.userId, "STARTER")}
                  className="lineup-freeze__pick"
                >
                  Starter
                </button>
                <button
                  type="button"
                  aria-pressed={slot === "BENCH"}
                  onClick={() => choose(player.userId, "BENCH")}
                  className="lineup-freeze__pick"
                >
                  Bench
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="lineup-freeze__status">
        {starters.length} starter{starters.length === 1 ? "" : "s"} · {bench.length} on the bench
      </p>
      {error ? (
        <p role="alert" className="lineup-freeze__error">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="lineup-freeze__save"
        disabled={busy || starters.length === 0 || starters.length > 40 || bench.length > 40}
        onClick={submit}
      >
        {busy ? "Saving…" : "Save lineup"}
      </button>
    </section>
  );
}
