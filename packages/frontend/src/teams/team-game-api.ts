import type { FootballFormatInput } from "@hooma/contracts";
import type {
  TeamGameFormationInput,
  TeamGameSide,
  TeamGameScore,
  TeamGameUnofficialCommand,
  TeamGameUnofficialState,
} from "@hooma/contracts/team-games";
import { request, type HoomaTransport } from "../http";

export type TeamGameParticipantView = {
  id: string;
  side: TeamGameSide;
  source: "TEAM_PLAYER" | "GUEST";
  user: {
    id: string;
    presentation: { displayName: string; username: string; photoUrl?: string | null } | null;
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
  game: {
    id: string;
    kind: "CHALLENGE" | "INTERNAL";
    format: string;
    status: string;
    homeTeamId: string;
    awayTeamId: string;
  };
  editable: Record<TeamGameSide, boolean>;
  sides: Record<TeamGameSide, TeamGameSideView>;
};

export type TeamGameAttendance = {
  opensAt: string | null;
  open: boolean;
  /** True only for an active squad participant: the one who may check in. */
  eligible: boolean;
  checkedIn: boolean;
  checkedInUserIds: string[];
};

export type TeamGameScheduleProposal = {
  id: string;
  gameId: string;
  proposedByTeamId: string;
  startsAt: string;
  endsAt: string;
  venueName: string | null;
  address: string | null;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "WITHDRAWN" | "SUPERSEDED";
  createdAt: string;
};

export type TeamGameScheduleInput = {
  side: TeamGameSide;
  startsAt: string;
  endsAt: string;
  venueName?: string | null;
};

export type MatchWhistleMessage = {
  id: string;
  userId: string;
  body: string;
  createdAt: string;
  author: { displayName: string | null; username: string | null };
};

export type MatchWhistle = {
  opensAt: string;
  closesAt: string;
  messages: MatchWhistleMessage[];
  nextCursor: string | null;
};

export type TeamGameListItem = {
  id: string;
  kind: "CHALLENGE" | "INTERNAL";
  format: string;
  status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  scheduledAt: string | null;
  endsAt: string | null;
  venueName: string | null;
  address: string | null;
  place: { name: string } | null;
  homeTeam: { id: string; name: string };
  awayTeam: { id: string; name: string };
  unofficialScore?: TeamGameScore;
};

export function createTeamGameApi(transport: HoomaTransport) {
  return {
    unofficialResult: (gameId: string, signal: AbortSignal) =>
      request<TeamGameUnofficialState>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/unofficial-result`,
        { signal },
      ),
    saveUnofficialResult: (gameId: string, input: TeamGameUnofficialCommand) =>
      request<TeamGameUnofficialState>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/unofficial-result`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    tactics: (gameId: string) =>
      request<TeamGameTactics>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/tactics`,
      ),
    changeFormat: (gameId: string, format: FootballFormatInput) =>
      request<{ format: FootballFormatInput }>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/format`,
        { method: "PUT", body: JSON.stringify({ format }) },
      ),
    saveFormation: (gameId: string, side: TeamGameSide, input: TeamGameFormationInput) =>
      request<TeamGameFormationView>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/sides/${side}/formation`,
        { method: "PUT", body: JSON.stringify(input) },
      ),
    addParticipant: (gameId: string, side: TeamGameSide, userId: string) =>
      request<{ added: boolean }>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/sides/${side}/participants`,
        { method: "POST", body: JSON.stringify({ userId }) },
      ),
    removeParticipant: (gameId: string, side: TeamGameSide, userId: string) =>
      request<{ removed: boolean }>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/sides/${side}/participants/${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      ),
    cancelGame: (gameId: string) =>
      request<{ cancelled: boolean }>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/cancel`,
        { method: "POST" },
      ),
    attendance: (gameId: string) =>
      request<TeamGameAttendance>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/check-ins`,
      ),
    checkIn: (gameId: string, location?: { latitude: number; longitude: number }) =>
      request<{ checkedIn: boolean; checkedInAt: string }>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/check-in`,
        { method: "POST", body: JSON.stringify(location ?? {}) },
      ),
    scheduleProposals: (gameId: string) =>
      request<{ proposals: TeamGameScheduleProposal[] }>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/schedule-proposals`,
      ),
    propose: (gameId: string, input: TeamGameScheduleInput) =>
      request<TeamGameScheduleProposal>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/schedule-proposals`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    respondToProposal: (
      gameId: string,
      proposalId: string,
      action: "accept" | "decline" | "withdraw",
    ) =>
      request<TeamGameScheduleProposal>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/schedule-proposals/${encodeURIComponent(proposalId)}/${action}`,
        { method: "POST" },
      ),
    matchWhistle: (gameId: string, cursor?: string) =>
      request<MatchWhistle>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/match-whistle${
          cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""
        }`,
      ),
    postMatchWhistle: (gameId: string, body: string) =>
      request<MatchWhistleMessage>(
        transport,
        `/api/v1/teams/games/${encodeURIComponent(gameId)}/match-whistle/messages`,
        { method: "POST", body: JSON.stringify({ body }) },
      ),
    teamGames: (teamId: string) =>
      request<{ games: TeamGameListItem[] }>(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/games`,
      ),
  };
}
