import type { WhistleListItem, WhistleService } from "../../whistle/application/whistle.service.js";
import {
  MATCH_WHISTLE_MAX_LENGTH,
  evaluateMatchWhistle,
  type MatchWhistleDenial,
} from "../domain/team-game-match-whistle-policy.js";
import { TeamGameError } from "./team-game.error.js";
import type { TeamGameMatchWhistleRepository } from "./team-game-match-whistle.repository.js";

export interface TeamGameMatchWhistleAccess {
  /** Authorised manager of one participating side (not permanent Team Room membership). */
  isSideManager(userId: string, teamId: string): Promise<boolean>;
}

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
    private readonly whistle: Pick<WhistleService, "listMatchMessages" | "createMatchMessage">,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async read(userId: string, gameId: string) {
    const game = await this.authorize(userId, gameId);
    const { window, denial } = evaluateMatchWhistle(game, this.now());
    if (denial) throw denied(denial);
    return {
      opensAt: window!.opensAt.toISOString(),
      closesAt: window!.closesAt.toISOString(),
      messages: (await this.whistle.listMatchMessages(gameId, window!.closesAt)).map(present),
    };
  }

  async post(userId: string, gameId: string, rawBody: string) {
    const game = await this.authorize(userId, gameId);
    const body = rawBody.trim();
    if (body.length < 1 || body.length > MATCH_WHISTLE_MAX_LENGTH)
      throw new TeamGameError(
        400,
        "MATCH_WHISTLE_BODY_INVALID",
        `Message must be 1-${MATCH_WHISTLE_MAX_LENGTH} characters`,
      );
    const { window, denial } = evaluateMatchWhistle(game, this.now());
    if (denial || !window) throw denied(denial ?? "NO_KICKOFF");
    return present(await this.whistle.createMatchMessage(userId, gameId, body, window.closesAt));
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
