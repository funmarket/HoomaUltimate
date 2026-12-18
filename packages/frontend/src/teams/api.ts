import type {
  TeamCapabilityInput,
  TeamGameSpectatorPage,
  TeamGameSpectatorSummary,
  TeamChallengeCreateInput,
  TeamCreateInput,
  TeamLineupInput,
  TeamUpdateInput,
} from "@hooma/contracts";
import type {
  ManagedTeam,
  PublicTeamList,
  PublicTeamSummary,
  TeamChallengeMessageView,
  TeamChallengeSummary,
  TeamControlDetail,
  TeamGameDetail,
  TeamGameSummary,
  TeamLineupView,
  TeamListFilters,
} from "../api";
import { request, requestBinary, requestBlob, type HoomaTransport } from "../http";

function publicListPath(filters: TeamListFilters = {}): string {
  const params = new URLSearchParams();
  const search = filters.search?.trim();
  const city = filters.city?.trim();
  const houma = filters.houma?.trim();
  if (search) params.set("search", search);
  if (city) params.set("city", city);
  if (houma) params.set("houma", houma);
  if (filters.cursor) params.set("cursor", filters.cursor);
  params.set("limit", String(filters.limit ?? 30));
  return `/api/public/v1/teams?${params.toString()}`;
}

export function createTeamsApi(transport: HoomaTransport) {
  return {
    identityContent: (id: string, slot: "badge" | "banner") =>
      requestBlob(
        transport,
        "/api/v1/teams/" + encodeURIComponent(id) + "/identity/" + slot + "/content",
      ),
    uploadIdentity: (id: string, slot: "badge" | "banner", file: File) =>
      requestBinary<{ mediaId: string }>(
        transport,
        "/api/v1/teams/" + encodeURIComponent(id) + "/identity/" + slot + "/upload",
        file,
        file.type,
        { method: "POST" },
      ),
    publicList: (filters?: TeamListFilters, signal?: AbortSignal) =>
      request<PublicTeamList>(transport, publicListPath(filters), signal ? { signal } : undefined),
    mine: () => request<PublicTeamSummary[]>(transport, "/api/v1/teams/mine"),
    managed: () => request<ManagedTeam[]>(transport, "/api/v1/teams/managed"),
    publicDetail: (teamId: string) =>
      request<TeamControlDetail>(transport, `/api/public/v1/teams/${encodeURIComponent(teamId)}`),
    controlDetail: (teamId: string) =>
      request<TeamControlDetail>(transport, `/api/v1/teams/${encodeURIComponent(teamId)}/control`),
    create: (input: TeamCreateInput) =>
      request<{ id: string }>(transport, "/api/v1/teams", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (teamId: string, input: TeamUpdateInput) =>
      request(transport, `/api/v1/teams/${encodeURIComponent(teamId)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    archive: (teamId: string) =>
      request<{ ok: true }>(transport, `/api/v1/teams/${encodeURIComponent(teamId)}`, {
        method: "DELETE",
      }),
    addPlayer: (teamId: string, userId: string) =>
      request(transport, `/api/v1/teams/${encodeURIComponent(teamId)}/players`, {
        method: "POST",
        body: JSON.stringify({ userId }),
      }),
    removePlayer: (teamId: string, userId: string) =>
      request(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/players/${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      ),
    assignAssistant: (
      teamId: string,
      userId: string,
      capabilities: readonly TeamCapabilityInput[],
    ) =>
      request(transport, `/api/v1/teams/${encodeURIComponent(teamId)}/assistants`, {
        method: "POST",
        body: JSON.stringify({ userId, capabilities }),
      }),
    revokeAssistant: (teamId: string, userId: string) =>
      request(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/assistants/${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      ),
    currentLineup: (teamId: string) =>
      request<TeamLineupView | null>(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/lineups/current`,
      ),
    saveCurrentLineup: (teamId: string, input: TeamLineupInput) =>
      request<TeamLineupView>(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/lineups/current`,
        {
          method: "PUT",
          body: JSON.stringify(input),
        },
      ),
    createChallenge: (input: TeamChallengeCreateInput) =>
      request(transport, "/api/v1/teams/challenges", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    incomingChallenges: () =>
      request<TeamChallengeSummary[]>(transport, "/api/v1/teams/challenges/incoming"),
    outgoingChallenges: () =>
      request<TeamChallengeSummary[]>(transport, "/api/v1/teams/challenges/outgoing"),
    games: () => request<TeamGameSummary[]>(transport, "/api/v1/teams/games"),
    discoverGames: (cursor: string | null, signal: AbortSignal) =>
      request<TeamGameSpectatorPage>(
        transport,
        `/api/v1/teams/games/discover${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
        { signal },
      ),
    spectatorGame: (gameId: string) =>
      request<TeamGameSpectatorSummary>(
        transport,
        `/api/v1/teams/games/discover/${encodeURIComponent(gameId)}`,
      ),
    game: (id: string) =>
      request<TeamGameDetail>(transport, `/api/v1/teams/games/${encodeURIComponent(id)}`),
    challenge: (id: string) =>
      request<TeamChallengeSummary>(
        transport,
        `/api/v1/teams/challenges/${encodeURIComponent(id)}`,
      ),
    challengeMessages: (id: string) =>
      request<TeamChallengeMessageView[]>(
        transport,
        `/api/v1/teams/challenges/${encodeURIComponent(id)}/messages`,
      ),
    sendChallengeMessage: (id: string, body: string) =>
      request<TeamChallengeMessageView>(
        transport,
        `/api/v1/teams/challenges/${encodeURIComponent(id)}/messages`,
        { method: "POST", body: JSON.stringify({ body }) },
      ),
    acceptChallenge: (id: string) =>
      request(transport, `/api/v1/teams/challenges/${encodeURIComponent(id)}/accept`, {
        method: "POST",
      }),
    declineChallenge: (id: string) =>
      request(transport, `/api/v1/teams/challenges/${encodeURIComponent(id)}/decline`, {
        method: "POST",
      }),
    cancelChallenge: (id: string) =>
      request(transport, `/api/v1/teams/challenges/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
      }),
  };
}
