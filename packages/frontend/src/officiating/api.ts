import type {
  OfficiatingActivation,
  OfficiatingAddedTime,
  OfficiatingAppointment,
  OfficiatingEvent,
  OfficiatingPeriod,
  OfficiatingReportConfirm,
  OfficiatingReportReturn,
  OfficiatingReportSubmit,
  OfficiatingResponse,
  OfficiatingRevoke,
  OfficiatingState,
  OfficiatingStoppage,
  TeamGameOfficiatingSetup,
  TeamGameOfficiatingSetupState,
} from "@hooma/contracts/officiating";
import { request, type HoomaTransport } from "../http";

const base = "/api/v1/tournaments";

function json(method: string, body?: unknown): RequestInit {
  return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

/** The Referee Board for one Tournament fixture. Every call is a real server command; nothing is simulated here. */
export function createRefereeBoardApi(
  transport: HoomaTransport,
  context: "TOURNAMENT" | "TEAM_GAME" = "TOURNAMENT",
) {
  const board = (tournamentId: string, matchId: string) =>
    context === "TEAM_GAME"
      ? `/api/v1/teams/games/${encodeURIComponent(matchId)}/referee`
      : `${base}/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/referee`;
  return {
    state: (tournamentId: string, matchId: string, signal?: AbortSignal) =>
      request<OfficiatingState>(
        transport,
        board(tournamentId, matchId),
        signal ? { signal } : undefined,
      ),
    setActivation: (tournamentId: string, matchId: string, input: OfficiatingActivation) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/activation`,
        json("PUT", input),
      ),
    appoint: (tournamentId: string, matchId: string, input: OfficiatingAppointment) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/appointment`,
        json("POST", input),
      ),
    respond: (tournamentId: string, matchId: string, input: OfficiatingResponse) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/appointment/response`,
        json("POST", input),
      ),
    revoke: (tournamentId: string, matchId: string, input: OfficiatingRevoke) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/appointment/revoke`,
        json("POST", input),
      ),
    period: (tournamentId: string, matchId: string, input: OfficiatingPeriod) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/period`,
        json("POST", input),
      ),
    stoppage: (tournamentId: string, matchId: string, input: OfficiatingStoppage) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/stoppage`,
        json("POST", input),
      ),
    addedTime: (tournamentId: string, matchId: string, input: OfficiatingAddedTime) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/added-time`,
        json("POST", input),
      ),
    submitReport: (tournamentId: string, matchId: string, input: OfficiatingReportSubmit) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/report`,
        json("POST", input),
      ),
    returnReport: (tournamentId: string, matchId: string, input: OfficiatingReportReturn) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/report/return`,
        json("POST", input),
      ),
    confirmReport: (tournamentId: string, matchId: string, input: OfficiatingReportConfirm) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/report/confirm`,
        json("POST", input),
      ),
    recordEvent: (tournamentId: string, matchId: string, input: OfficiatingEvent) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/events`,
        json("POST", input),
      ),
  };
}

export type RefereeBoardApi = ReturnType<typeof createRefereeBoardApi>;

export function createTeamGameOfficiatingApi(transport: HoomaTransport, gameId: string) {
  const path = `/api/v1/teams/games/${encodeURIComponent(gameId)}/referee/setup`;
  return {
    state: (signal?: AbortSignal) =>
      request<TeamGameOfficiatingSetupState>(transport, path, signal ? { signal } : undefined),
    apply: (input: TeamGameOfficiatingSetup) =>
      request<TeamGameOfficiatingSetupState>(transport, path, json("POST", input)),
  };
}
