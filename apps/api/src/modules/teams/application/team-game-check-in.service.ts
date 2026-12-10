import { evaluateCheckIn, type CheckInDenial } from "../domain/team-game-check-in-policy.js";
import { TeamGameError } from "./team-game.error.js";
import type { TeamGameCheckInRepository } from "./team-game-check-in.repository.js";

export interface TeamGameCheckInAccess {
  canViewTeam(userId: string, teamId: string): Promise<boolean>;
}

const DENIALS: Record<CheckInDenial, [number, string]> = {
  NO_KICKOFF: [409, "Check-in opens once the kickoff is confirmed"],
  CLOSED_GAME: [409, "This game is closed"],
  NOT_OPEN: [409, "Check-in has not opened yet"],
  ENDED: [409, "This game has ended"],
};

export class TeamGameCheckInService {
  constructor(
    private readonly repository: TeamGameCheckInRepository,
    private readonly access: TeamGameCheckInAccess,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async checkIn(
    userId: string,
    gameId: string,
    location: { latitude: number; longitude: number } | null,
  ) {
    const game = await this.requireGame(gameId);
    if (!(await this.repository.isActiveParticipant(gameId, userId)))
      throw new TeamGameError(
        403,
        "TEAM_GAME_NOT_IN_SQUAD",
        "Only the published squad can check in",
      );
    const { denial } = evaluateCheckIn(game, this.now());
    if (denial) {
      const [status, message] = DENIALS[denial];
      throw new TeamGameError(status, `TEAM_GAME_CHECK_IN_${denial}`, message);
    }
    const record = await this.repository.record({
      gameId,
      userId,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
    });
    return { checkedIn: true, checkedInAt: record.checkedInAt.toISOString() };
  }

  /** Attendance for members of either side and for squad participants, guests included. */
  async attendance(userId: string, gameId: string) {
    const game = await this.requireGame(gameId);
    const [home, away, inSquad] = await Promise.all([
      this.access.canViewTeam(userId, game.homeTeamId),
      this.access.canViewTeam(userId, game.awayTeamId),
      this.repository.isActiveParticipant(gameId, userId),
    ]);
    if (!home && !away && !inSquad)
      throw new TeamGameError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    const { opensAt, denial } = evaluateCheckIn(game, this.now());
    const checkedInUserIds = await this.repository.listCheckedInUserIds(gameId);
    return {
      opensAt: opensAt?.toISOString() ?? null,
      open: denial === null,
      eligible: inSquad,
      checkedIn: checkedInUserIds.includes(userId),
      checkedInUserIds,
    };
  }

  private async requireGame(gameId: string) {
    const game = await this.repository.getGame(gameId);
    if (!game) throw new TeamGameError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    return game;
  }
}
