import { TeamError } from "../domain/team-error.js";
import type {
  TeamGameListRepository,
  TeamGameSpectatorCursor,
} from "./team-game-list.repository.js";

export interface TeamGameListAccess {
  /** Active players, managers and Platform Admin. */
  canViewTeam(userId: string, teamId: string): Promise<boolean>;
}

const MAX_GAMES = 50;
const SPECTATOR_PAGE_SIZE = 30;

function decodeCursor(value: unknown): TeamGameSpectatorCursor | null {
  if (value === undefined) return null;
  if (typeof value === "string" && value.length <= 100) {
    const [time, id, ...extra] = value.split("~");
    if (time && id && !extra.length && /^[a-zA-Z0-9_-]{1,60}$/.test(id)) {
      const createdAt = new Date(time);
      if (!isNaN(createdAt.getTime()) && createdAt.toISOString() === time) return { id, createdAt };
    }
  }
  throw new TeamError(400, "TEAM_GAME_CURSOR_INVALID", "Invalid games cursor");
}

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
      throw new TeamError(404, "TEAM_NOT_FOUND", "Team not found");
    return {
      games: (await this.repository.listForTeam(teamId, MAX_GAMES)).map((game) => ({
        ...game,
        scheduledAt: game.scheduledAt?.toISOString() ?? null,
        endsAt: game.endsAt?.toISOString() ?? null,
      })),
    };
  }

  async discover(cursor: unknown) {
    const rows = await this.repository.listForSpectator(
      decodeCursor(cursor),
      SPECTATOR_PAGE_SIZE + 1,
    );
    const page = rows.slice(0, SPECTATOR_PAGE_SIZE);
    const last = page.at(-1);
    return {
      games: page.map(({ game }) => game),
      nextCursor:
        last && rows.length > SPECTATOR_PAGE_SIZE
          ? `${last.createdAt.toISOString()}~${last.game.id}`
          : null,
    };
  }

  async spectatorGame(gameId: string) {
    const game = await this.repository.getForSpectator(gameId);
    if (!game) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    return game;
  }
}
