import type { TeamGameSide } from "@hooma/contracts/team-games";
import { request, type HoomaTransport } from "../http";

export type TeamGameGuestInvite = {
  id: string;
  gameId: string;
  side: TeamGameSide;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  createdAt: string;
  invitedUserId: string;
  invitedUsername: string | null;
  teamName: string;
  opponentName: string;
  scheduledAt: string | null;
};

const base = "/api/v1/teams/games";

export function createTeamGameGuestApi(transport: HoomaTransport) {
  return {
    invite: (gameId: string, side: TeamGameSide, username: string) =>
      request<{ invited: boolean }>(
        transport,
        `${base}/${encodeURIComponent(gameId)}/sides/${side}/guest-invites`,
        { method: "POST", body: JSON.stringify({ username }) },
      ),
    forSide: (gameId: string, side: TeamGameSide) =>
      request<TeamGameGuestInvite[]>(
        transport,
        `${base}/${encodeURIComponent(gameId)}/sides/${side}/guest-invites`,
      ),
    cancel: (inviteId: string) =>
      request<{ cancelled: boolean }>(
        transport,
        `${base}/guest-invites/${encodeURIComponent(inviteId)}`,
        { method: "DELETE" },
      ),
    incoming: () => request<TeamGameGuestInvite[]>(transport, `${base}/guest-invites/incoming`),
    accept: (inviteId: string) =>
      request<{ status: "ACCEPTED" }>(
        transport,
        `${base}/guest-invites/${encodeURIComponent(inviteId)}/accept`,
        { method: "POST" },
      ),
    decline: (inviteId: string) =>
      request<{ status: "DECLINED" }>(
        transport,
        `${base}/guest-invites/${encodeURIComponent(inviteId)}/decline`,
        { method: "POST" },
      ),
  };
}
