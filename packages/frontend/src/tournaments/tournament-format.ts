import { FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import { deviceTimezone } from "../time/device-timezone";
import type { TournamentDetail, TournamentSummary } from "@hooma/contracts/tournaments";

export function formatLabel(format: TournamentSummary["format"]): string {
  return `${FOOTBALL_FORMAT_PLAYER_COUNTS[format]}-a-side`;
}

export function statusLabel(status: TournamentSummary["status"]): string {
  return {
    REGISTRATION_OPEN: "Registration open",
    IN_PROGRESS: "In progress",
    COMPLETED: "Finished",
    CANCELLED: "Cancelled",
  }[status];
}

export function statusTone(status: TournamentSummary["status"]): "accent" | "gold" | "neutral" {
  if (status === "REGISTRATION_OPEN") return "accent";
  return status === "IN_PROGRESS" ? "gold" : "neutral";
}

/** "Final", "Semi-finals", "Quarter-finals", then "Round n" counted from the first round. */
export function roundLabel(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return "Final";
  if (fromEnd === 1) return "Semi-finals";
  if (fromEnd === 2) return "Quarter-finals";
  return `Round ${round}`;
}

export function groupRounds(matches: TournamentDetail["matches"]) {
  const rounds = new Map<number, TournamentDetail["matches"]>();
  for (const match of matches) rounds.set(match.round, [...(rounds.get(match.round) ?? []), match]);
  return [...rounds.entries()].sort(([a], [b]) => a - b);
}

/** The round to show first: the earliest with a match still to play, otherwise the last. */
export function currentRound(rounds: ReturnType<typeof groupRounds>): number {
  const open = rounds.find(([, matches]) => matches.some((match) => !match.completedAt));
  return open ? open[0] : (rounds.at(-1)?.[0] ?? 1);
}

function stamp(iso: string, timeZone: string, withDate: boolean): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    ...(withDate ? { weekday: "short", day: "numeric", month: "short" } : {}),
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function dayOf(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));
}

/**
 * A stored instant as the viewer's own clock shows it. When the tournament's scheduled-event zone gives a
 * different wall time, that event time is appended (with its date when the calendar day differs) so neither
 * reading replaces the other.
 */
export function formatKickoff(iso: string, eventTimeZone: string): string {
  const deviceZone = deviceTimezone();
  const local = stamp(iso, deviceZone, true);
  const event = stamp(iso, eventTimeZone, dayOf(iso, deviceZone) !== dayOf(iso, eventTimeZone));
  return stamp(iso, eventTimeZone, true) === local ? local : `${local} · ${event} ${eventTimeZone}`;
}
