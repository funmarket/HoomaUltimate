import type { PrismaClient } from "@hooma/database";
import { calculatePlayHoomaScore } from "../modules/events/domain/play-hooma-score.js";
import { readPlayScoringParticipation } from "../modules/events/infrastructure/prisma-play-scoring-participation.js";
import { createPlaySportingRecords } from "./play-sporting-records.js";

export function calculatePlayScoreFromRecords(
  play: Awaited<ReturnType<ReturnType<typeof createPlaySportingRecords>>>,
  participation: { organized: number; attended: number; noShows: number },
  official: readonly { goals: number; yellowCards: number; redCards: number }[] = [],
) {
  return calculatePlayHoomaScore([...play.final, ...play.live, ...official], participation);
}

/** Only adopted result facts are score inputs; for Teams, the latest result revision owns each game. */
export async function readOfficialScoreFacts(database: PrismaClient, userId: string) {
  const [teams, tournaments] = await Promise.all([
    database.$queryRaw<Array<{ goals: number; yellowCards: number; redCards: number }>>`
      SELECT fact.goals, fact."yellowCards", fact."redCards"
      FROM "TeamGameOfficialResult" result
      JOIN "TeamGameOfficialFact" fact ON fact."resultId" = result.id
      WHERE fact."userId" = ${userId}
        AND fact.role = 'PLAYER'
        AND result.revision = (
          SELECT MAX(latest.revision)
          FROM "TeamGameOfficialResult" latest
          WHERE latest."gameId" = result."gameId"
        )
    `,
    database.tournamentConfirmedFact.findMany({
      where: { userId, role: "PLAYER", match: { completedAt: { not: null } } },
      select: { goals: true, yellowCards: true, redCards: true },
    }),
  ]);
  return [...teams, ...tournaments];
}

/** One read path for the public Player Card and the private Play Passport score. */
export function createPlayHoomaScoreReader(database: PrismaClient) {
  const readPlayRecords = createPlaySportingRecords(database);
  return async (userId: string): Promise<number> => {
    const [play, participation, official] = await Promise.all([
      readPlayRecords(userId),
      readPlayScoringParticipation(database, userId),
      readOfficialScoreFacts(database, userId),
    ]);
    return calculatePlayScoreFromRecords(play, participation, official);
  };
}
