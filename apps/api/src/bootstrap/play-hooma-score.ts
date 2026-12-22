import type { PrismaClient } from "@hooma/database";
import { calculatePlayHoomaScore } from "../modules/events/domain/play-hooma-score.js";
import { readPlayScoringParticipation } from "../modules/events/infrastructure/prisma-play-scoring-participation.js";
import { createPlaySportingRecords } from "./play-sporting-records.js";

export function calculatePlayScoreFromRecords(
  play: Awaited<ReturnType<ReturnType<typeof createPlaySportingRecords>>>,
  participation: { organized: number; attended: number; noShows: number },
) {
  return calculatePlayHoomaScore([...play.final, ...play.live], participation);
}

/** One read path for the public Player Card and the private Play Passport score. */
export function createPlayHoomaScoreReader(database: PrismaClient) {
  const readPlayRecords = createPlaySportingRecords(database);
  return async (userId: string): Promise<number> => {
    const [play, participation] = await Promise.all([
      readPlayRecords(userId),
      readPlayScoringParticipation(database, userId),
    ]);
    return calculatePlayScoreFromRecords(play, participation);
  };
}
