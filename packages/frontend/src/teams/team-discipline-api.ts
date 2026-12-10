import { request, type HoomaTransport } from "../http";

export type TeamDisciplineCard = {
  id: string;
  kind: "YELLOW" | "RED";
  userId: string;
  issuedByUserId: string;
  gameId: string | null;
  reason: string;
  suspendedUntil: string | null;
  consumedByRedId: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
};

export function createTeamDisciplineApi(transport: HoomaTransport) {
  const base = (teamId: string) => `/api/v1/teams/${encodeURIComponent(teamId)}`;
  return {
    history: (teamId: string) =>
      request<{ cards: TeamDisciplineCard[] }>(transport, `${base(teamId)}/discipline`),
    issueYellow: (teamId: string, userId: string, reason: string) =>
      request<{ yellow: TeamDisciplineCard; red: TeamDisciplineCard | null }>(
        transport,
        `${base(teamId)}/players/${encodeURIComponent(userId)}/yellow-cards`,
        { method: "POST", body: JSON.stringify({ reason }) },
      ),
    voidCard: (teamId: string, cardId: string, reason: string) =>
      request<TeamDisciplineCard>(
        transport,
        `${base(teamId)}/discipline/${encodeURIComponent(cardId)}/void`,
        { method: "POST", body: JSON.stringify({ reason }) },
      ),
  };
}
