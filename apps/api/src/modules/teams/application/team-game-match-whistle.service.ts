import type { WhistleListItem, WhistleService } from "../../whistle/application/whistle.service.js";
import {
  evaluateMatchWhistle,
  type MatchWhistleDenial,
} from "../domain/team-game-match-whistle-policy.js";
import { TeamGameError } from "./team-game.error.js";
import type { TeamGameMatchWhistleRepository } from "./team-game-match-whistle.repository.js";

export interface TeamGameMatchWhistleAccess {
  /** Authorised manager of one participating side (not permanent Team Room membership). */
  isSideManager(userId: string, teamId: string): Promise<boolean>;
}

const RETAIN_ATTEMPTS = 3;

const DENIALS: Record<MatchWhistleDenial, string> = {
  NO_KICKOFF: "Match Whistle opens once the kickoff is scheduled",
  CLOSED_GAME: "This game is cancelled",
  NOT_OPEN: "Match Whistle has not opened yet",
  CLOSED: "Match Whistle has closed",
};

/** Match Whistle: the temporary conversation of one TeamGame, authorised per match, not per Team Room. */
export class TeamGameMatchWhistleService {
  constructor(
    private readonly repository: TeamGameMatchWhistleRepository,
    private readonly access: TeamGameMatchWhistleAccess,
    private readonly whistle: Pick<
      WhistleService,
      "listMatchMessages" | "createMatchMessage" | "extendMatchMessages"
    >,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async read(userId: string, gameId: string, cursor?: string) {
    const game = await this.authorize(userId, gameId);
    const { window, denial } = evaluateMatchWhistle(game, this.now());
    if (denial) throw denied(denial);
    return {
      opensAt: window!.opensAt.toISOString(),
      closesAt: window!.closesAt.toISOString(),
      ...(await this.page(gameId, window!.closesAt, cursor)),
    };
  }

  private async page(gameId: string, closesAt: Date, cursor?: string) {
    const { items, nextCursor } = await this.whistle.listMatchMessages(gameId, closesAt, cursor);
    return { messages: items.map(present), nextCursor };
  }

  async post(userId: string, gameId: string, rawBody: string) {
    const game = await this.authorize(userId, gameId);
    const { window, denial } = evaluateMatchWhistle(game, this.now());
    if (denial || !window) throw denied(denial ?? "NO_KICKOFF");
    return present(await this.whistle.createMatchMessage(userId, gameId, rawBody, window.closesAt));
  }

  /**
   * After a schedule change, extend retention of still-live messages to the game's current closing
   * time. The closing time is read under a shared game lock, so a stale call can never extend past a
   * newer schedule, and nothing is extended once the game is cancelled. Extension only ever lengthens
   * (live bodies, GT); expired messages are never restored. Bounded retry: access itself always
   * follows the live schedule, so a failed attempt only leaves older messages on their earlier expiry.
   */
  async retainAfterScheduleChange(gameId: string): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.repository.withConfirmedClosingTime(gameId, (closesAt) =>
          this.whistle.extendMatchMessages(gameId, closesAt),
        );
        return;
      } catch (error) {
        if (attempt >= RETAIN_ATTEMPTS) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 250));
      }
    }
  }

  private async authorize(userId: string, gameId: string) {
    const game = await this.repository.getGame(gameId);
    if (!game) throw new TeamGameError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    const allowed =
      (await this.repository.isActiveParticipant(gameId, userId)) ||
      (await this.access.isSideManager(userId, game.homeTeamId)) ||
      (await this.access.isSideManager(userId, game.awayTeamId));
    // Everyone else, public users included, learns nothing about the match conversation.
    if (!allowed) throw new TeamGameError(404, "TEAM_GAME_NOT_FOUND", "Game not found");
    return game;
  }
}

function denied(denial: MatchWhistleDenial) {
  return new TeamGameError(409, `MATCH_WHISTLE_${denial}`, DENIALS[denial]);
}

function present(message: WhistleListItem) {
  const author = message.author?.presentation;
  return {
    id: message.id,
    userId: message.authorUserId,
    body: message.body,
    createdAt: message.createdAt,
    expiresAt: message.expiresAt,
    author: {
      displayName: author?.displayName ?? null,
      username: author?.username ?? null,
    },
  };
}
