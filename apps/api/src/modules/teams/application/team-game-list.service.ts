import { TeamGameError } from "./team-game.error.js";
import type { TeamGameListRepository } from "./team-game-list.repository.js";

export interface TeamGameListAccess {
  /** Active players, managers and Platform Admin. */
  canViewTeam(userId: string, teamId: string): Promise<boolean>;
}

const MAX_GAMES = 50;

/**
 * Everyone who can view a Team sees its games, challenge and internal alike. This is only the
 * match summary: lineups, squads, attendance and the match conversation keep their own authorization.
 */
export class TeamGameListService {
  constructor(
    private readonly repository: TeamGameListRepository,
    private readonly access: TeamGameListAccess,
  ) {}

  async list(userId: string, teamId: string) {
    if (!(await this.access.canViewTeam(userId, teamId)))
      throw new TeamGameError(404, "TEAM_NOT_FOUND", "Team not found");
    return {
      games: (await this.repository.listForTeam(teamId, MAX_GAMES)).map((game) => ({
        ...game,
        scheduledAt: game.scheduledAt?.toISOString() ?? null,
        endsAt: game.endsAt?.toISOString() ?? null,
      })),
    };
  }
}
