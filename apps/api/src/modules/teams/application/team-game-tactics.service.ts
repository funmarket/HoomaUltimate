import type { FootballFormatInput } from "@hooma/contracts";
import type { TeamGameFormationInput, TeamGameSide } from "@hooma/contracts/team-games";
import { gameFormationError, validateGameFormation } from "../domain/team-game-formation-policy.js";
import { TeamError } from "../domain/team-error.js";
import type { TeamGameTacticsRepository } from "./team-game-tactics.repository.js";

/** Narrow capabilities this service needs from the Teams authorization owner. */
export interface TeamGameTacticsAccess {
  canViewTeam(userId: string, teamId: string): Promise<boolean>;
  requireManageLineup(userId: string, teamId: string): Promise<void>;
}

export class TeamGameTacticsService {
  constructor(
    private readonly repository: TeamGameTacticsRepository,
    private readonly access: TeamGameTacticsAccess,
  ) {}

  /** Both sides' squads and formations for members/managers of either side; opponent data is read-only. */
  async matchTactics(userId: string, gameId: string) {
    const game = await this.requireGame(gameId);
    const [viewHome, viewAway] = await Promise.all([
      this.access.canViewTeam(userId, game.homeTeamId),
      game.awayTeamId === game.homeTeamId
        ? Promise.resolve(false)
        : this.access.canViewTeam(userId, game.awayTeamId),
    ]);
    if (!viewHome && !viewAway) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    const [editableHome, editableAway] = await Promise.all([
      this.canEdit(userId, game.homeTeamId),
      game.awayTeamId === game.homeTeamId
        ? Promise.resolve(false)
        : this.canEdit(userId, game.awayTeamId),
    ]);
    const internalEditable = game.kind === "INTERNAL" && editableHome;
    return {
      game,
      editable: {
        HOME: editableHome || internalEditable,
        AWAY: editableAway || internalEditable,
      },
      sides: await this.repository.readSides(gameId),
    };
  }

  async saveSideFormation(
    userId: string,
    gameId: string,
    side: TeamGameSide,
    formation: TeamGameFormationInput,
  ) {
    const game = await this.requireGame(gameId);
    if (game.status === "COMPLETED" || game.status === "CANCELLED" || game.status === "ABANDONED")
      throw new TeamError(409, "TEAM_GAME_CLOSED", "This game is closed for formation changes");
    const teamId = side === "HOME" ? game.homeTeamId : game.awayTeamId;
    if (!(await this.access.canViewTeam(userId, teamId)))
      throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    await this.access.requireManageLineup(userId, teamId);
    const participantIds = new Set(await this.repository.listSideParticipantIds(gameId, side));
    const violation = validateGameFormation(formation, game.format, participantIds);
    if (violation) throw gameFormationError(violation);
    return this.repository.saveFormation({ gameId, teamId, side, userId, formation });
  }

  /** The match size belongs to the match, so either side's lineup manager changes it for both. */
  async changeFormat(userId: string, gameId: string, format: FootballFormatInput) {
    const { editable } = await this.matchTactics(userId, gameId);
    if (!editable.HOME && !editable.AWAY)
      throw new TeamError(403, "TEAM_CAPABILITY_REQUIRED", "You cannot change this match");
    if (!(await this.repository.changeFormat(gameId, format)))
      throw new TeamError(409, "TEAM_GAME_STARTED", "The match has started, so its size is fixed");
    return { format };
  }

  private async requireGame(gameId: string) {
    const game = await this.repository.getGame(gameId);
    if (!game) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    return game;
  }

  private async canEdit(userId: string, teamId: string): Promise<boolean> {
    try {
      await this.access.requireManageLineup(userId, teamId);
      return true;
    } catch {
      return false;
    }
  }
}
