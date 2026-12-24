import type { TeamJoinRequestStatus } from "@hooma/contracts/team-join-requests";
import { request, type HoomaTransport } from "../http";

export type OwnTeamJoinRequest = {
  id: string;
  status: TeamJoinRequestStatus;
  message: string | null;
  createdAt: string;
  respondedAt: string | null;
  team: { id: string; name: string; badgeUrl: string | null };
};

export type TeamJoinRequestForManager = {
  id: string;
  teamId: string;
  message: string | null;
  createdAt: string;
  requester: {
    userId: string;
    username: string | null;
    displayName: string | null;
    photoUrl: string | null;
  };
};

const base = (teamId: string) => `/api/v1/teams/${encodeURIComponent(teamId)}/join-requests`;
const byId = (requestId: string) => `/api/v1/teams/join-requests/${encodeURIComponent(requestId)}`;

export function createTeamJoinRequestApi(transport: HoomaTransport) {
  return {
    request: (teamId: string, message?: string) =>
      request<{ requested: boolean }>(transport, base(teamId), {
        method: "POST",
        body: JSON.stringify(message ? { message } : {}),
      }),
    own: (teamId: string) =>
      request<{ isPlayer: boolean; request: OwnTeamJoinRequest | null }>(
        transport,
        `${base(teamId)}/own`,
      ),
    listForTeam: (teamId: string) => request<TeamJoinRequestForManager[]>(transport, base(teamId)),
    cancel: (requestId: string) => request(transport, byId(requestId), { method: "DELETE" }),
    accept: (requestId: string) =>
      request(transport, `${byId(requestId)}/accept`, { method: "POST" }),
    decline: (requestId: string) =>
      request(transport, `${byId(requestId)}/decline`, { method: "POST" }),
  };
}
