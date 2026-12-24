import type { TeamJoinRequestStatus } from "@hooma/contracts/team-join-requests";

export interface TeamJoinRequestRequester {
  readonly userId: string;
  readonly username: string | null;
  readonly displayName: string | null;
  readonly photoUrl: string | null;
}

/** A pending request as a roster manager sees it. */
export interface TeamJoinRequestForManager {
  readonly id: string;
  readonly teamId: string;
  readonly message: string | null;
  readonly createdAt: Date;
  readonly requester: TeamJoinRequestRequester;
}

/** The viewer's own request, with enough of the Team to render it. */
export interface TeamJoinRequestForRequester {
  readonly id: string;
  readonly status: TeamJoinRequestStatus;
  readonly message: string | null;
  readonly createdAt: Date;
  readonly respondedAt: Date | null;
  readonly team: { readonly id: string; readonly name: string; readonly badgeUrl: string | null };
}

export type JoinRequestResult =
  "REQUESTED" | "ALREADY_PENDING" | "ALREADY_PLAYER" | "OFFER_PENDING";
export type JoinRespondResult = "ACCEPTED" | "DECLINED" | "NOT_FOUND" | "NOT_PENDING";

export interface TeamJoinRequestRepository {
  /** The Team's lifecycle status, or null when it does not exist. */
  getTeamStatus(teamId: string): Promise<"ACTIVE" | "ARCHIVED" | null>;
  /** Creates, or re-opens after a decision or cancellation, the one request per Team and user. */
  request(input: {
    teamId: string;
    requesterUserId: string;
    message: string | null;
  }): Promise<JoinRequestResult>;
  isActivePlayer(teamId: string, userId: string): Promise<boolean>;
  /** The viewer's latest request for one Team, if any. */
  findOwn(teamId: string, requesterUserId: string): Promise<TeamJoinRequestForRequester | null>;
  listPendingForTeam(teamId: string): Promise<TeamJoinRequestForManager[]>;
  getRequestTeam(requestId: string): Promise<{ teamId: string } | null>;
  cancel(
    requestId: string,
    requesterUserId: string,
  ): Promise<"CANCELLED" | "NOT_FOUND" | "NOT_PENDING">;
  /** Accepting makes the requester an active player in the same transaction. */
  respond(input: {
    requestId: string;
    responderUserId: string;
    accept: boolean;
  }): Promise<JoinRespondResult>;
}
