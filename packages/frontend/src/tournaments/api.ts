import type {
  TournamentCreate,
  TournamentDetail,
  TournamentDrawPreview,
  TournamentDrawPreviewInput,
  TournamentEntry,
  TournamentEntryDecision,
  TournamentMatch,
  TournamentMatchResult,
  TournamentMatchSchedule,
  TournamentResultCorrection,
  TournamentCoachingBoard,
  TournamentTeamHistory,
  TournamentResultRevision,
  TournamentStart,
  TournamentSummary,
} from "@hooma/contracts/tournaments";
import { request, type HoomaTransport } from "../http";

const base = "/api/v1/tournaments";

function json(method: string, body?: unknown): RequestInit {
  return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

export function createTournamentsApi(transport: HoomaTransport) {
  const path = (tournamentId: string) => `${base}/${encodeURIComponent(tournamentId)}`;
  return {
    list: (status: TournamentSummary["status"], cursor?: string, signal?: AbortSignal) => {
      const query = new URLSearchParams({ status });
      if (cursor) query.set("cursor", cursor);
      return request<{ items: TournamentSummary[]; nextCursor: string | null }>(
        transport,
        `${base}?${query}`,
        signal ? { signal } : undefined,
      );
    },
    create: (input: TournamentCreate) =>
      request<TournamentSummary>(transport, base, json("POST", input)),
    detail: (tournamentId: string, signal?: AbortSignal) =>
      request<TournamentDetail>(transport, path(tournamentId), signal ? { signal } : undefined),
    register: (tournamentId: string, teamId: string) =>
      request<TournamentEntry>(
        transport,
        `${path(tournamentId)}/entries`,
        json("POST", { teamId }),
      ),
    decide: (
      tournamentId: string,
      entryId: string,
      decision: TournamentEntryDecision["decision"],
    ) =>
      request<TournamentEntry>(
        transport,
        `${path(tournamentId)}/entries/${encodeURIComponent(entryId)}/decision`,
        json("POST", { decision }),
      ),
    withdraw: (tournamentId: string, entryId: string) =>
      request<TournamentEntry>(
        transport,
        `${path(tournamentId)}/entries/${encodeURIComponent(entryId)}/withdraw`,
        json("POST"),
      ),
    drawPreview: (tournamentId: string, input: TournamentDrawPreviewInput = {}) =>
      request<TournamentDrawPreview>(
        transport,
        `${path(tournamentId)}/draw-preview`,
        json("POST", input),
      ),
    start: (tournamentId: string, input: TournamentStart = {}) =>
      request<TournamentDetail>(transport, `${path(tournamentId)}/start`, json("POST", input)),
    cancel: (tournamentId: string) =>
      request<void>(transport, `${path(tournamentId)}/cancel`, json("POST")),
    schedule: (tournamentId: string, matchId: string, input: TournamentMatchSchedule) =>
      request<TournamentMatch>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}`,
        json("PATCH", input),
      ),
    recordResult: (tournamentId: string, matchId: string, input: TournamentMatchResult) =>
      request<TournamentMatch>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/result`,
        json("POST", input),
      ),
    teamHistory: (teamId: string, signal?: AbortSignal) =>
      request<TournamentTeamHistory>(
        transport,
        `${base}/teams/${encodeURIComponent(teamId)}/history`,
        signal ? { signal } : undefined,
      ),
    coachingBoard: (tournamentId: string, entryId: string, signal?: AbortSignal) =>
      request<TournamentCoachingBoard>(
        transport,
        `${path(tournamentId)}/entries/${encodeURIComponent(entryId)}/coaching`,
        signal ? { signal } : undefined,
      ),
    resultHistory: (tournamentId: string, matchId: string, signal?: AbortSignal) =>
      request<{ items: TournamentResultRevision[] }>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/result/history`,
        signal ? { signal } : undefined,
      ),
    correctResult: (tournamentId: string, matchId: string, input: TournamentResultCorrection) =>
      request<TournamentMatch>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/result/correction`,
        json("POST", input),
      ),
  };
}
