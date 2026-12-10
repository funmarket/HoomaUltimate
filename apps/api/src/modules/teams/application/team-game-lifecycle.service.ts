import { TeamGameError } from "./team-game.error.js";
import type { TeamGameLifecycleRepository } from "./team-game-lifecycle.repository.js";

/** Narrow capabilities needed from the Teams authorization owner. */
export interface TeamGameLifecycleAccess {
  canViewTeam(userId: string, teamId: string): Promise<boolean>;
  requireCoach(userId: string, teamId: string): Promise<void>;
}

/** Cancellation of a Team game by the Coach of either side, before kickoff only. */
export class TeamGameLifecycleService {
  constructor(
    private readonly repository: TeamGameLifecycleRepository,
    private readonly access: TeamGameLifecycleAccess,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async cancel(actorId: string, gameId: string) {
    const game = await this.repository.getGame(gameId);
    if (!game) throw new TeamGameError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    let coachOfAGame = false;
    let canView = false;
    for (const teamId of [game.homeTeamId, game.awayTeamId]) {
      if (!(await this.access.canViewTeam(actorId, teamId))) continue;
      canView = true;
      coachOfAGame = await this.access.requireCoach(actorId, teamId).then(
        () => true,
        () => false,
      );
      if (coachOfAGame) break;
    }
    if (!canView) throw new TeamGameError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    if (!coachOfAGame)
      throw new TeamGameError(403, "TEAM_COACH_REQUIRED", "Only a Team Coach can cancel this game");
    const now = this.now();
    if (game.scheduledAt && game.scheduledAt <= now)
      throw new TeamGameError(
        409,
        "TEAM_GAME_STARTED",
        "A game that has started cannot be cancelled",
      );
    if (!(await this.repository.cancel(gameId, actorId, now)))
      throw new TeamGameError(409, "TEAM_GAME_CLOSED", "This game is already closed");
    return { cancelled: true };
  }
}
