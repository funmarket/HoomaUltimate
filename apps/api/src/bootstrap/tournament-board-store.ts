import type { PrismaClient } from "@hooma/database";
import type { PrismaTournamentRepository } from "../modules/tournaments/infrastructure/prisma-tournament.repository.js";
import { PrismaRefereeBoardStore } from "../modules/officiating/infrastructure/prisma-referee-board.store.js";

export function createTournamentBoardStore(
  database: PrismaClient,
  tournamentRepository: PrismaTournamentRepository,
) {
  return new PrismaRefereeBoardStore(database, undefined, async (tx, input) => {
    if (input.context.type !== "TOURNAMENT") throw new Error("Invalid Tournament result target");
    await tournamentRepository.recordOfficialResultInTransaction(tx, {
      tournamentId: input.context.tournamentId,
      matchId: input.context.matchId,
      result: {
        homeScore: input.homeScore,
        awayScore: input.awayScore,
        ...(input.shootout && {
          homePenalties: input.shootout.home,
          awayPenalties: input.shootout.away,
        }),
      },
      reportRef: input.reportRef,
      recordedByUserId: input.recordedByUserId,
      facts: input.facts,
      ...(input.advancement && { advancement: input.advancement }),
    });
  });
}
