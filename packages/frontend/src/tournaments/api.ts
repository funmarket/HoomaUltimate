import type {
  TournamentCreate,
  TournamentDetail,
  TournamentEntry,
  TournamentEntryDecision,
  TournamentMatch,
  TournamentMatchResult,
  TournamentMatchSchedule,
  TournamentResultCorrection,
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
    list: (status?: TournamentSummary["status"]) =>
      request<{ items: TournamentSummary[]; nextCursor: string | null }>(
        transport,
        status ? `${base}?status=${status}` : base,
      ),
    create: (input: TournamentCreate) =>
      request<TournamentSummary>(transport, base, json("POST", input)),
    detail: (tournamentId: string) => request<TournamentDetail>(transport, path(tournamentId)),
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
    resultHistory: (tournamentId: string, matchId: string) =>
      request<{ items: TournamentResultRevision[] }>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/result/history`,
      ),
    correctResult: (tournamentId: string, matchId: string, input: TournamentResultCorrection) =>
      request<TournamentMatch>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/result/correction`,
        json("POST", input),
      ),
  };
}
