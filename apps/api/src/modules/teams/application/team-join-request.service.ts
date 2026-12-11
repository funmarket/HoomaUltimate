import { TeamError } from "../domain/team-error.js";
import type { TeamJoinRequestRepository } from "./team-join-request.repository.js";

export interface TeamJoinRequestAccess {
  canViewTeam(userId: string, teamId: string): Promise<boolean>;
  requireManageRoster(userId: string, teamId: string): Promise<void>;
}

/**
 * Teams-owned join requests: anyone who can see a Team may ask to join its roster; the roster
 * managers (MANAGE_ROSTER) decide. Accepting adds the player; nothing else about the Team changes.
 */
export class TeamJoinRequestService {
  constructor(
    private readonly repository: TeamJoinRequestRepository,
    private readonly access: TeamJoinRequestAccess,
  ) {}

  async request(userId: string, teamId: string, message: string | null) {
    if (
      (await this.repository.getTeamStatus(teamId)) !== "ACTIVE" ||
      !(await this.access.canViewTeam(userId, teamId))
    )
      throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    const result = await this.repository.request({
      teamId,
      requesterUserId: userId,
      message: message || null,
    });
    if (result === "ALREADY_PLAYER")
      throw new TeamError(409, "TEAM_JOIN_ALREADY_PLAYER", "You are already on this Team");
    if (result === "OFFER_PENDING")
      throw new TeamError(
        409,
        "TEAM_JOIN_OFFER_PENDING",
        "This Team already offered you a spot. Answer the offer instead",
      );
    return { requested: result === "REQUESTED" };
  }

  async own(userId: string, teamId: string) {
    if (!(await this.access.canViewTeam(userId, teamId)))
      throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    const [isPlayer, request] = await Promise.all([
      this.repository.isActivePlayer(teamId, userId),
      this.repository.findOwn(teamId, userId),
    ]);
    return { isPlayer, request };
  }

  async cancel(userId: string, requestId: string) {
    const result = await this.repository.cancel(requestId, userId);
    if (result === "NOT_FOUND")
      throw new TeamError(404, "TEAM_JOIN_REQUEST_NOT_FOUND", "Request not found");
    if (result === "NOT_PENDING")
      throw new TeamError(409, "TEAM_JOIN_REQUEST_CLOSED", "This request is no longer pending");
    return { cancelled: true };
  }

  async listForTeam(userId: string, teamId: string) {
    await this.access.requireManageRoster(userId, teamId);
    return this.repository.listPendingForTeam(teamId);
  }

  async respond(userId: string, requestId: string, accept: boolean) {
    const request = await this.repository.getRequestTeam(requestId);
    if (!request) throw new TeamError(404, "TEAM_JOIN_REQUEST_NOT_FOUND", "Request not found");
    await this.access.requireManageRoster(userId, request.teamId);
    const result = await this.repository.respond({
      requestId,
      responderUserId: userId,
      accept,
    });
    if (result === "NOT_FOUND")
      throw new TeamError(404, "TEAM_JOIN_REQUEST_NOT_FOUND", "Request not found");
    if (result === "NOT_PENDING")
      throw new TeamError(409, "TEAM_JOIN_REQUEST_CLOSED", "This request is no longer pending");
    return { status: result };
  }
}
