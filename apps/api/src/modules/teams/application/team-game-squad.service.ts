import type { TeamGameSide } from "@hooma/contracts/team-games";
import { TeamError } from "../domain/team-error.js";
import type { TeamGameTacticsAccess } from "./team-game-tactics.service.js";
import type { TeamGameSquadRepository } from "./team-game-squad.repository.js";

/** Squad changes for one side of a game, by that Team's lineup managers only. */
export class TeamGameSquadService {
  constructor(
    private readonly repository: TeamGameSquadRepository,
    private readonly access: TeamGameTacticsAccess,
  ) {}

  async addPlayer(actorId: string, gameId: string, side: TeamGameSide, userId: string) {
    const teamId = await this.authorize(actorId, gameId, side);
    const result = await this.repository.addPlayer({
      gameId,
      teamId,
      side,
      userId,
      selectedByUserId: actorId,
    });
    if (result === "NOT_ACTIVE_PLAYER")
      throw new TeamError(
        409,
        "TEAM_GAME_NOT_ACTIVE_PLAYER",
        "Only active Team players can join the squad",
      );
    if (result === "ON_OTHER_SIDE")
      throw new TeamError(
        409,
        "TEAM_GAME_PLAYER_ON_OTHER_SIDE",
        "This player is already on the other side",
      );
    return { added: result === "ADDED" };
  }

  async removePlayer(actorId: string, gameId: string, side: TeamGameSide, userId: string) {
    await this.authorize(actorId, gameId, side);
    const result = await this.repository.removePlayer({
      gameId,
      side,
      userId,
      removedByUserId: actorId,
    });
    if (result === "NOT_IN_SQUAD")
      throw new TeamError(404, "TEAM_GAME_NOT_IN_SQUAD", "This player is not in the squad");
    if (result === "IS_STARTER")
      throw new TeamError(
        409,
        "TEAM_GAME_PLAYER_IS_STARTER",
        "Replace this starter in the formation first",
      );
    return { removed: true };
  }

  private async authorize(actorId: string, gameId: string, side: TeamGameSide): Promise<string> {
    const game = await this.repository.getGame(gameId);
    if (!game) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    const teamId = side === "HOME" ? game.homeTeamId : game.awayTeamId;
    if (!(await this.access.canViewTeam(actorId, teamId)))
      throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    await this.access.requireManageLineup(actorId, teamId);
    if (game.status === "COMPLETED" || game.status === "CANCELLED" || game.status === "ABANDONED")
      throw new TeamError(409, "TEAM_GAME_CLOSED", "This game is closed for squad changes");
    return teamId;
  }
}
