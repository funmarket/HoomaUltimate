import { matchdayChatWindow } from "@hooma/domain/matchday";

export const MATCH_WHISTLE_MAX_LENGTH = 1200;

export type MatchWhistleDenial = "NO_KICKOFF" | "CLOSED_GAME" | "NOT_OPEN" | "CLOSED";

/**
 * Match Whistle is open from six hours before a confirmed kickoff until six hours after the game ends
 * (kickoff when no end is set). The window is the shared matchday timing, never Team Room state.
 */
export function evaluateMatchWhistle(
  game: { status: string; scheduledAt: Date | null; endsAt: Date | null },
  now: Date,
): { window: { opensAt: Date; closesAt: Date } | null; denial: MatchWhistleDenial | null } {
  if (game.status === "CANCELLED") return { window: null, denial: "CLOSED_GAME" };
  if (!game.scheduledAt) return { window: null, denial: "NO_KICKOFF" };
  const window = matchdayChatWindow(game.scheduledAt, game.endsAt);
  if (now < window.opensAt) return { window, denial: "NOT_OPEN" };
  if (now >= window.closesAt) return { window, denial: "CLOSED" };
  return { window, denial: null };
}
