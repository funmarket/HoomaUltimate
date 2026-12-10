import type { TeamGameSide } from "@hooma/contracts/team-games";
import { TeamGameError } from "./team-game.error.js";
import type { TeamGameTacticsAccess } from "./team-game-tactics.service.js";
import type { TeamGameGuestRepository } from "./team-game-guest.repository.js";

/** Teams-owned guest invitations: managers invite a HOOMA user to one side; the invitee decides. */
export class TeamGameGuestService {
  constructor(
    private readonly repository: TeamGameGuestRepository,
    private readonly access: TeamGameTacticsAccess,
  ) {}

  async invite(actorId: string, gameId: string, side: TeamGameSide, username: string) {
    const teamId = await this.authorize(actorId, gameId, side);
    const invitedUserId = await this.repository.findUserIdByUsername(username.trim());
    if (!invitedUserId)
      throw new TeamGameError(404, "TEAM_GAME_GUEST_NOT_FOUND", "No HOOMA user has that username");
    if (invitedUserId === actorId)
      throw new TeamGameError(409, "TEAM_GAME_GUEST_SELF", "You cannot invite yourself");
    const result = await this.repository.invite({
      gameId,
      teamId,
      side,
      invitedUserId,
      invitedByUserId: actorId,
    });
    if (result === "ALREADY_IN_SQUAD")
      throw new TeamGameError(
        409,
        "TEAM_GAME_GUEST_IN_SQUAD",
        "This player is already in the squad",
      );
    if (result === "ON_OTHER_SIDE")
      throw new TeamGameError(
        409,
        "TEAM_GAME_PLAYER_ON_OTHER_SIDE",
        "This player is already on the other side",
      );
    return { invited: result === "INVITED" };
  }

  async listForGame(actorId: string, gameId: string, side: TeamGameSide) {
    await this.authorize(actorId, gameId, side, false);
    return this.repository.listForGame(gameId, side);
  }

  async cancel(actorId: string, inviteId: string) {
    const invite = await this.repository.getInviteGame(inviteId);
    if (!invite)
      throw new TeamGameError(404, "TEAM_GAME_GUEST_INVITE_NOT_FOUND", "Invitation not found");
    await this.access.requireManageLineup(actorId, invite.teamId);
    if ((await this.repository.cancel(inviteId)) === "NOT_PENDING")
      throw new TeamGameError(
        409,
        "TEAM_GAME_GUEST_INVITE_CLOSED",
        "This invitation is no longer pending",
      );
    return { cancelled: true };
  }

  incoming(userId: string) {
    return this.repository.listIncoming(userId);
  }

  async respond(userId: string, inviteId: string, accept: boolean) {
    const result = await this.repository.respond({ inviteId, userId, accept });
    if (result === "NOT_FOUND")
      throw new TeamGameError(404, "TEAM_GAME_GUEST_INVITE_NOT_FOUND", "Invitation not found");
    if (result === "NOT_PENDING")
      throw new TeamGameError(
        409,
        "TEAM_GAME_GUEST_INVITE_CLOSED",
        "This invitation is no longer pending",
      );
    if (result === "CLOSED")
      throw new TeamGameError(409, "TEAM_GAME_CLOSED", "This game is closed");
    if (result === "ON_OTHER_SIDE")
      throw new TeamGameError(
        409,
        "TEAM_GAME_PLAYER_ON_OTHER_SIDE",
        "You are already on the other side of this game",
      );
    return { status: result };
  }

  private async authorize(
    actorId: string,
    gameId: string,
    side: TeamGameSide,
    requireOpen = true,
  ): Promise<string> {
    const game = await this.repository.getGame(gameId);
    if (!game) throw new TeamGameError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    const teamId = side === "HOME" ? game.homeTeamId : game.awayTeamId;
    if (!(await this.access.canViewTeam(actorId, teamId)))
      throw new TeamGameError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    await this.access.requireManageLineup(actorId, teamId);
    if (requireOpen && (game.status === "COMPLETED" || game.status === "CANCELLED"))
      throw new TeamGameError(409, "TEAM_GAME_CLOSED", "This game is closed for squad changes");
    return teamId;
  }
}
