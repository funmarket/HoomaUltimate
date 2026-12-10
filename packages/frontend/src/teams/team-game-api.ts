import type { TeamGameFormationInput, TeamGameSide } from "@hooma/contracts/team-games";
import { request, type HoomaTransport } from "../http";

export type TeamGameParticipantView = {
  id: string;
  side: TeamGameSide;
  source: "TEAM_PLAYER" | "GUEST";
  user: {
    id: string;
    presentation: { displayName: string; username: string } | null;
  };
};

export type TeamGameFormationView = {
  id: string;
  side: TeamGameSide;
  name: string;
  formation: string;
  matchFormat: string;
  published: boolean;
  isCurrent: boolean;
  slots: Array<{
    participantId: string | null;
    position: string;
    x: number;
    y: number;
    isStarter: boolean;
    sortOrder: number;
  }>;
  bench: Array<{ participantId: string; sortOrder: number }>;
};

export type TeamGameSideView = {
  participants: TeamGameParticipantView[];
  formation: TeamGameFormationView | null;
};

export type TeamGameTactics = {
  game: { id: string; kind: "CHALLENGE" | "INTERNAL"; format: string; status: string };
  editable: Record<TeamGameSide, boolean>;
  sides: Record<TeamGameSide, TeamGameSideView>;
};

export function createTeamGameApi(transport: HoomaTransport) {
  return {
    tactics: (gameId: string) =>
      request<TeamGameTactics>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/tactics`,
      ),
    saveFormation: (gameId: string, side: TeamGameSide, input: TeamGameFormationInput) =>
      request<TeamGameFormationView>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/sides/${side}/formation`,
        { method: "PUT", body: JSON.stringify(input) },
      ),
  };
}
