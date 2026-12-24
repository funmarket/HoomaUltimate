import { matchdayCheckInOpensAt } from "@hooma/domain/matchday";

export type CheckInDenial = "NO_KICKOFF" | "CLOSED_GAME" | "NOT_OPEN" | "ENDED";

/** Check-in is open from 60 minutes before the confirmed kickoff until the game ends (kickoff when no end). */
export function evaluateCheckIn(
  game: { status: string; scheduledAt: Date | null; endsAt: Date | null },
  now: Date,
): { opensAt: Date | null; denial: CheckInDenial | null } {
  if (game.status === "CANCELLED" || game.status === "COMPLETED" || game.status === "ABANDONED")
    return { opensAt: null, denial: "CLOSED_GAME" };
  if (game.status !== "CONFIRMED" || !game.scheduledAt)
    return { opensAt: null, denial: "NO_KICKOFF" };
  const opensAt = matchdayCheckInOpensAt(game.scheduledAt);
  if (now < opensAt) return { opensAt, denial: "NOT_OPEN" };
  if (game.endsAt && now > game.endsAt) return { opensAt, denial: "ENDED" };
  return { opensAt, denial: null };
}
