import type { PrismaClient } from "@hooma/database";
import { TeamError } from "../domain/team-error.js";
import type {
  TeamGameOfficialResultInput,
  TeamGameOfficialResultOutcome,
  TeamGameOfficialResultWriter,
} from "../application/team-game-official-result.writer.js";

/**
 * Writes a TeamGame's official result in one transaction that first locks the game row (the lock every TeamGame
 * write takes). Only a CONFIRMED game takes a result. A replay of the same report returns REPLAYED without writing.
 * Every player fact must name an active participant of this game on the side the fact states.
 */
export class PrismaTeamGameOfficialResultWriter implements TeamGameOfficialResultWriter {
  constructor(private readonly db: PrismaClient) {}

  record(input: TeamGameOfficialResultInput): Promise<TeamGameOfficialResultOutcome> {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT "status"::text AS "status" FROM "TeamGame" WHERE "id" = ${input.gameId} FOR UPDATE`;
      const game = locked[0];
      if (!game) throw new TeamError(404, "TEAM_GAME_NOT_FOUND", "Team game not found");

      const existing = await tx.teamGameOfficialResult.findUnique({
        where: { gameId: input.gameId },
      });
      if (existing) {
        if (
          existing.reportRef === input.reportRef &&
          existing.homeScore === input.homeScore &&
          existing.awayScore === input.awayScore
        ) {
          return "REPLAYED" as const;
        }
        throw new TeamError(
          409,
          "TEAM_GAME_RESULT_ALREADY_RECORDED",
          "This game already has a different official result",
        );
      }
      if (game.status !== "CONFIRMED") {
        throw new TeamError(
          409,
          "TEAM_GAME_NOT_CONFIRMED",
          "Only a confirmed game takes an official result",
        );
      }
      const reportUsed = await tx.teamGameOfficialResult.findUnique({
        where: { reportRef: input.reportRef },
      });
      if (reportUsed) {
        throw new TeamError(
          409,
          "TEAM_GAME_REPORT_REFERENCE_USED",
          "This report already produced a result",
        );
      }

      const playerIds = input.facts
        .filter((fact) => fact.role === "PLAYER")
        .map((fact) => fact.userId);
      const participants = await tx.teamGameParticipant.findMany({
        where: { gameId: input.gameId, removedAt: null, userId: { in: playerIds } },
        select: { userId: true, side: true },
      });
      const sideOf = new Map(participants.map((row) => [row.userId, row.side]));
      for (const fact of input.facts) {
        if (fact.role !== "PLAYER") continue;
        if (!fact.side || sideOf.get(fact.userId) !== fact.side) {
          throw new TeamError(
            422,
            "TEAM_GAME_FACT_NOT_PARTICIPANT",
            "A player fact must name an active participant of this game on the side they featured for",
          );
        }
      }

      await tx.teamGameOfficialResult.create({
        data: {
          gameId: input.gameId,
          reportRef: input.reportRef,
          homeScore: input.homeScore,
          awayScore: input.awayScore,
          recordedByUserId: input.recordedByUserId,
          facts: {
            create: input.facts.map((fact) => ({
              userId: fact.userId,
              role: fact.role,
              side: fact.side,
              appearance: fact.appearance,
              goals: fact.goals,
              yellowCards: fact.yellowCards,
              redCards: fact.redCards,
              fouls: fact.fouls,
            })),
          },
        },
      });
      return "RECORDED" as const;
    });
  }
}
