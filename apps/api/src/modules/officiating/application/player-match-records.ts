import type { PlayerMatchRecords } from "@hooma/contracts/officiating";
import type { TournamentViewerTeamStats } from "@hooma/contracts/tournaments";
import { clockSecondsAt, goalsFor } from "../domain/match-clock.js";
import { effectiveMatchEvents, officialFacts } from "../domain/official-facts.js";
import type { RefereeBoardStore } from "./referee-board.store.js";

export type MatchRecord = {
  matchId: string;
  appearance: boolean;
  goals: number;
  assists?: number | null;
  yellowCards: number;
  redCards: number;
  fouls: number;
  playingSeconds?: number | null;
};

export async function readLiveMatchFacts(store: RefereeBoardStore, matchId: string) {
  const { board, open, events, lineup } = await store.readBoard(matchId);
  const now = new Date();
  if (
    !board?.kickedOffAt ||
    (!board.reviewDeadlineAt &&
      (board.phase === "FULL_TIME" ||
        !board.operationalDeadlineAt ||
        board.operationalDeadlineAt <= now)) ||
    open?.status !== "ACTIVE"
  )
    return null;
  const current = effectiveMatchEvents(events);
  return {
    score: goalsFor(current),
    facts: officialFacts({
      lineup,
      events: current,
      refereeUserId: open.officialUserId,
      matchClockSeconds: clockSecondsAt(board, now),
    }),
  };
}

/** Team-level facts include unassigned events and never publish player identity. */
export async function readViewerMatchStats(
  store: Pick<RefereeBoardStore, "readBoard">,
  matchId: string,
  entries: { home: string | null; away: string | null },
): Promise<Pick<
  TournamentViewerTeamStats,
  "home" | "away" | "tracked" | "live" | "events"
> | null> {
  const { board, open, events, lineup, report } = await store.readBoard(matchId);
  if (!board?.kickedOffAt || open?.status !== "ACTIVE") return null;
  const confirmed = report?.status === "CONFIRMED";
  if (
    !confirmed &&
    !board.reviewDeadlineAt &&
    (board.phase === "FULL_TIME" ||
      !board.operationalDeadlineAt ||
      board.operationalDeadlineAt <= new Date())
  )
    return null;
  const current = effectiveMatchEvents(events);
  const facts = officialFacts({
    lineup,
    events: current,
    refereeUserId: open.officialUserId,
  });
  const score = goalsFor(current);
  const aggregate = (side: "HOME" | "AWAY", entryId: string | null) => {
    if (!entryId) return null;
    const sideEvents = current.filter((event) => event.side === side);
    const players = facts.filter((fact) => fact.role === "PLAYER" && fact.teamEntryId === entryId);
    return {
      appearances: players.filter((fact) => fact.appearance).length,
      goals: side === "HOME" ? score.home : score.away,
      assists: sideEvents.filter((event) => event.kind === "GOAL" && event.assistUserId).length,
      fouls: sideEvents.filter((event) => event.kind === "FOUL").length,
      yellowCards: sideEvents.filter(
        (event) => event.kind === "CARD" && event.cardKind === "YELLOW",
      ).length,
      redCards:
        players.reduce((total, fact) => total + fact.redCards, 0) +
        sideEvents.filter(
          (event) => event.kind === "CARD" && event.cardKind === "RED" && !event.playerUserId,
        ).length,
      substitutions: sideEvents.filter((event) => event.kind === "SUB").length,
    };
  };
  return {
    tracked: true,
    live: !confirmed,
    events: [...current]
      .sort((a, b) => b.revision - a.revision)
      .map((event) => ({
        id: event.id,
        kind: event.kind,
        side: event.side,
        cardKind: event.cardKind,
        clockSeconds: event.clockSeconds,
        periodNumber: event.periodNumber,
      })),
    home: aggregate("HOME", entries.home),
    away: aggregate("AWAY", entries.away),
  };
}

export async function readLivePlayerFacts(
  store: RefereeBoardStore,
  matchId: string,
  userId: string,
): Promise<MatchRecord | null> {
  const current = await readLiveMatchFacts(store, matchId);
  const player = current?.facts.find((fact) => fact.role === "PLAYER" && fact.userId === userId);
  return player ? { ...player, matchId } : null;
}

export function summarizeMatchRecords(
  final: MatchRecord[],
  live: MatchRecord[],
): PlayerMatchRecords {
  const finalized = new Set(final.map((row) => row.matchId));
  const current = live.filter((row) => !finalized.has(row.matchId));
  const facts = [...final, ...current];
  const seconds = facts.filter((row) => row.playingSeconds != null);
  return {
    trackedMatches: facts.length,
    liveMatches: current.length,
    playedMatches: final.filter((row) => row.appearance).length,
    goals: facts.reduce((total, row) => total + row.goals, 0),
    assists: facts.reduce((total, row) => total + (row.assists ?? 0), 0),
    fouls: facts.reduce((total, row) => total + row.fouls, 0),
    yellowCards: facts.reduce((total, row) => total + row.yellowCards, 0),
    redCards: facts.reduce((total, row) => total + row.redCards, 0),
    playingSeconds: seconds.length
      ? seconds.reduce((total, row) => total + (row.playingSeconds ?? 0), 0)
      : null,
  };
}
