import type { TeamGameSide } from "@hooma/contracts/team-games";

export interface TeamGameGuestGame {
  readonly id: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

export interface TeamGameGuestInviteView {
  readonly id: string;
  readonly gameId: string;
  readonly side: TeamGameSide;
  readonly status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  readonly createdAt: Date;
  readonly invitedUserId: string;
  readonly invitedUsername: string | null;
  readonly teamName: string;
  readonly opponentName: string;
  readonly scheduledAt: Date | null;
}

export type GuestInviteResult =
  "INVITED" | "ALREADY_PENDING" | "ALREADY_IN_SQUAD" | "ON_OTHER_SIDE";
export type GuestRespondResult =
  "ACCEPTED" | "DECLINED" | "NOT_FOUND" | "NOT_PENDING" | "CLOSED" | "ON_OTHER_SIDE";

export interface TeamGameGuestRepository {
  getGame(gameId: string): Promise<TeamGameGuestGame | null>;
  findUserIdByUsername(username: string): Promise<string | null>;
  /** Creates or re-opens (after decline/cancel) one invite per game and user. */
  invite(input: {
    gameId: string;
    teamId: string;
    side: TeamGameSide;
    invitedUserId: string;
    invitedByUserId: string;
  }): Promise<GuestInviteResult>;
  listForGame(gameId: string, side: TeamGameSide): Promise<TeamGameGuestInviteView[]>;
  getInviteGame(inviteId: string): Promise<{ gameId: string; teamId: string } | null>;
  cancel(inviteId: string): Promise<"CANCELLED" | "NOT_PENDING">;
  listIncoming(userId: string): Promise<TeamGameGuestInviteView[]>;
  /** Accepting creates (or restores) the GUEST participant in the same transaction. */
  respond(input: {
    inviteId: string;
    userId: string;
    accept: boolean;
  }): Promise<GuestRespondResult>;
}
