import { useEffect, useState } from "react";
import type { TournamentFrozenLineup } from "@hooma/contracts/tournaments";
import { HoomaApiError } from "../http";

/** The two lineup commands this form uses. Both are real server calls; the form simulates nothing. */
export interface LineupFreezeApi {
  readFrozenLineup(
    tournamentId: string,
    matchId: string,
    entryId: string,
    signal?: AbortSignal,
  ): Promise<TournamentFrozenLineup>;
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
  const [readAttempt, setReadAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setPlayers(null);
    setLoadError("");
    setSlots({});
    setFrozen(false);
    Promise.all([
      api.teamRoster(teamId, controller.signal),
      api.readFrozenLineup(tournamentId, matchId, entryId, controller.signal),
    ])
      .then(([response, saved]) => {
        if (controller.signal.aborted) return;
        const roster = response.players.map((player) => ({
          userId: player.userId,
          name: player.user.presentation?.displayName ?? "HOOMA user",
        }));
        const selection: Record<string, Slot> = {};
        if (saved) {
          for (const id of saved.starterUserIds) selection[id] = "STARTER";
          for (const id of saved.benchUserIds) selection[id] = "BENCH";
          // A frozen player may no longer be on the current Team roster.
          for (const id of Object.keys(selection)) {
            if (!roster.some((player) => player.userId === id)) {
              roster.push({ userId: id, name: "Unavailable player" });
            }
          }
        }
        setSlots(selection);
        setFrozen(saved !== null);
        if (saved) setError("");
        setPlayers(roster);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setLoadError(messageOf(caught, "The lineup could not be loaded."));
      });
    return () => controller.abort();
  }, [api, teamId, tournamentId, matchId, entryId, readAttempt]);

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
      setPlayers(null);
      setReadAttempt((attempt) => attempt + 1);
    } catch (caught) {
      if (
        caught instanceof HoomaApiError &&
        caught.code === "TOURNAMENT_LINEUP_OPPOSING_SIDE" &&
        caught.details &&
        typeof caught.details === "object" &&
        "conflictingPlayerIds" in caught.details &&
        Array.isArray(caught.details.conflictingPlayerIds)
      ) {
        const ids = caught.details.conflictingPlayerIds;
        const names = (players ?? [])
          .filter(({ userId }) => ids.includes(userId))
          .map(({ name }) => name);
        setError(
          names.length
            ? `A player can only appear on one side in this match. Remove ${names.join(", ")} from your starters or bench to save.`
            : caught.message,
        );
      } else {
        setError(messageOf(caught, "The lineup could not be saved. Try again."));
        // A lost response can hide a successful freeze. Reconcile without clearing the draft.
        if (
          !(caught instanceof HoomaApiError) ||
          caught.status >= 500 ||
          caught.code === "TOURNAMENT_LINEUP_FROZEN"
        ) {
          const saved = await api
            .readFrozenLineup(tournamentId, matchId, entryId)
            .catch(() => null);
          if (saved) {
            setPlayers(null);
            setReadAttempt((attempt) => attempt + 1);
          }
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="lineup-freeze" aria-label={`Lineup for ${teamName}`}>
      <h4 className="lineup-freeze__title">Lineup · {teamName}</h4>
      {loadError ? (
        <>
          <p role="alert" className="lineup-freeze__error">
            {loadError}
          </p>
          <button
            type="button"
            className="lineup-freeze__save"
            onClick={() => setReadAttempt((attempt) => attempt + 1)}
          >
            Retry lineup
          </button>
        </>
      ) : players === null ? (
        <p className="lineup-freeze__status">Loading the roster…</p>
      ) : players.length === 0 ? (
        <p className="lineup-freeze__status">This Team has no active players to choose from.</p>
      ) : (
        <ul className="lineup-freeze__list">
          {players
            .filter((player) => !frozen || slots[player.userId])
            .map((player) => {
              const slot = slots[player.userId];
              return (
                <li key={player.userId} className="lineup-freeze__row">
                  <span className="lineup-freeze__name">{player.name}</span>
                  <button
                    type="button"
                    disabled={frozen || busy}
                    aria-pressed={slot === "STARTER"}
                    onClick={() => choose(player.userId, "STARTER")}
                    className="lineup-freeze__pick"
                  >
                    Starter
                  </button>
                  <button
                    type="button"
                    disabled={frozen || busy}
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
        {frozen ? "Saved lineup · " : ""}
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
        disabled={
          frozen ||
          busy ||
          players === null ||
          Boolean(loadError) ||
          starters.length === 0 ||
          starters.length > 40 ||
          bench.length > 40
        }
        onClick={submit}
      >
        {frozen ? "Lineup saved" : busy ? "Saving…" : "Save lineup"}
      </button>
    </section>
  );
}
