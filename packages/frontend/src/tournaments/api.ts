import type {
  TournamentCreate,
  TournamentFrozenLineup,
  TournamentDetail,
  TournamentDrawPreview,
  TournamentDrawPreviewInput,
  TournamentEntry,
  TournamentEntryDecision,
  TournamentInvitationDecision,
  TournamentMatch,
  TournamentMatchResult,
  TournamentMatchSchedule,
  TournamentResultCorrection,
  TournamentCoachingBoard,
  TournamentTeamFacts,
  TournamentViewerTeamStats,
  TournamentTeamHistory,
  TournamentResultRevision,
  TournamentStart,
  TournamentSummary,
} from "@hooma/contracts/tournaments";
import type { TeamControlDetail } from "../api";
import { request, requestOrGuest, type HoomaTransport } from "../http";

const base = "/api/v1/tournaments";
const guestBase = "/api/public/v1/tournaments";

function json(method: string, body?: unknown): RequestInit {
  return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

export function createTournamentsApi(transport: HoomaTransport) {
  const path = (tournamentId: string) => `${base}/${encodeURIComponent(tournamentId)}`;
  const read = <T>(suffix: string, signal?: AbortSignal) =>
    requestOrGuest<T>(
      transport,
      `${base}${suffix}`,
      `${guestBase}${suffix}`,
      signal ? { signal } : undefined,
    );
  return {
    list: (status: TournamentSummary["status"], cursor?: string, signal?: AbortSignal) => {
      const query = new URLSearchParams({ status });
      if (cursor) query.set("cursor", cursor);
      return read<{ items: TournamentSummary[]; nextCursor: string | null }>(`?${query}`, signal);
    },
    create: (input: TournamentCreate) =>
      request<TournamentSummary>(transport, base, json("POST", input)),
    detail: (tournamentId: string, signal?: AbortSignal) =>
      read<TournamentDetail>(`/${encodeURIComponent(tournamentId)}`, signal),
    register: (tournamentId: string, teamId: string) =>
      request<TournamentEntry>(
        transport,
        `${path(tournamentId)}/entries`,
        json("POST", { teamId }),
      ),
    invite: (tournamentId: string, teamId: string) =>
      request<TournamentEntry>(
        transport,
        `${path(tournamentId)}/invitations`,
        json("POST", { teamId }),
      ),
    respondToInvitation: (
      tournamentId: string,
      entryId: string,
      input: TournamentInvitationDecision,
    ) =>
      request<TournamentEntry>(
        transport,
        `${path(tournamentId)}/entries/${encodeURIComponent(entryId)}/invitation-response`,
        json("POST", input),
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
    readFrozenLineup: (
      tournamentId: string,
      matchId: string,
      entryId: string,
      signal?: AbortSignal,
    ) =>
      request<TournamentFrozenLineup>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/lineup/${encodeURIComponent(entryId)}`,
        signal ? { signal } : undefined,
      ),
    /** A Team manager freezes one side's lineup before kickoff; the server checks authority and membership. */
    freezeLineup: (
      tournamentId: string,
      matchId: string,
      entryId: string,
      input: { starterUserIds: string[]; benchUserIds: string[] },
    ) =>
      request<void>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/lineup/${encodeURIComponent(entryId)}`,
        { method: "PUT", body: JSON.stringify(input) },
      ),
    /** The Team's own roster, the canonical source for lineup choices (read from the Team owner). */
    teamRoster: async (teamId: string, signal?: AbortSignal) => {
      const { players } = await request<Pick<TeamControlDetail, "players">>(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/control`,
        signal ? { signal } : undefined,
      );
      return {
        players: players.map(({ userId, user: { presentation } }) => ({
          userId,
          user: { presentation: presentation ? { displayName: presentation.displayName } : null },
        })),
      };
    },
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
    teamFacts: (tournamentId: string, matchId: string, signal?: AbortSignal) =>
      request<TournamentTeamFacts>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/team-facts`,
        signal ? { signal } : undefined,
      ),
    viewerStats: (tournamentId: string, matchId: string, signal?: AbortSignal) =>
      read<TournamentViewerTeamStats>(
        `/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/viewer-stats`,
        signal,
      ),
    resultHistory: (tournamentId: string, matchId: string, signal?: AbortSignal) =>
      read<{ items: TournamentResultRevision[] }>(
        `/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/result/history`,
        signal,
      ),
    correctResult: (tournamentId: string, matchId: string, input: TournamentResultCorrection) =>
      request<TournamentMatch>(
        transport,
        `${path(tournamentId)}/matches/${encodeURIComponent(matchId)}/result/correction`,
        json("POST", input),
      ),
  };
}
