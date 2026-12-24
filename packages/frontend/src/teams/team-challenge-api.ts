import type { FootballFormatInput } from "@hooma/contracts";
import { request, type HoomaTransport } from "../http";

export type TeamReadinessReason =
  "ROSTER_BELOW_MINIMUM" | "NO_PUBLISHED_LINEUP" | "LINEUP_INCOMPLETE" | "LINEUP_PLAYER_INACTIVE";

/** Own Team gets reason codes; the opponent's detail is deliberately only a boolean. */
export type TeamChallengeReadiness = {
  own: { ready: boolean; reasons: TeamReadinessReason[] };
  opponent: { ready: boolean };
};

export function createTeamChallengeApi(transport: HoomaTransport) {
  return {
    readiness: (teamId: string, opponentTeamId: string, format: FootballFormatInput) =>
      request<TeamChallengeReadiness>(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/challenge-readiness?opponentTeamId=${encodeURIComponent(opponentTeamId)}&format=${format}`,
      ),
  };
}
