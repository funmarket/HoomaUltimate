import { teamGameUnofficialCommandSchema } from "@hooma/contracts/team-games";
import { TeamError } from "../domain/team-error.js";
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

  unofficialState(actorId: string, gameId: string) {
    return this.repository.unofficialState(gameId, actorId, this.now());
  }

  saveUnofficial(actorId: string, gameId: string, body: unknown) {
    const input = teamGameUnofficialCommandSchema.parse(body);
    return this.repository.saveUnofficial(gameId, actorId, this.now(), input);
  }

  async cancel(actorId: string, gameId: string) {
    const game = await this.repository.getGame(gameId);
    if (!game) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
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
    if (!canView) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    if (!coachOfAGame)
      throw new TeamError(403, "TEAM_COACH_REQUIRED", "Only a Team Coach can cancel this game");
    const now = this.now();
    if (game.scheduledAt && game.scheduledAt <= now)
      throw new TeamError(409, "TEAM_GAME_STARTED", "A game that has started cannot be cancelled");
    if (!(await this.repository.cancel(gameId, actorId, now)))
      throw new TeamError(409, "TEAM_GAME_CLOSED", "This game is already closed");
    return { cancelled: true };
  }
}
