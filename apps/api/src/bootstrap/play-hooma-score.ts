import type { PrismaClient } from "@hooma/database";
import { summarizePlayHoomaScore } from "../modules/events/domain/play-hooma-score.js";
import { readPlayScoringParticipation } from "../modules/events/infrastructure/prisma-play-scoring-participation.js";
import { readPlayerCoachCards } from "../modules/teams/infrastructure/prisma-team-discipline.repository.js";
import { createPlaySportingRecords } from "./play-sporting-records.js";

export function summarizePlayScoreFromRecords(
  play: Awaited<ReturnType<ReturnType<typeof createPlaySportingRecords>>>,
  participation: { organized: number; attended: number; noShows: number },
  official: readonly { goals: number; yellowCards: number; redCards: number }[] = [],
  coachCards?: { scoringYellowCards: number; redCards: number },
) {
  return summarizePlayHoomaScore(
    [...play.final, ...play.live, ...official],
    participation,
    coachCards,
  );
}

export function calculatePlayScoreFromRecords(
  ...args: Parameters<typeof summarizePlayScoreFromRecords>
) {
  return summarizePlayScoreFromRecords(...args).rating;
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
  return async (userId: string) => {
    const [play, participation, official, coachCards] = await Promise.all([
      readPlayRecords(userId),
      readPlayScoringParticipation(database, userId),
      readOfficialScoreFacts(database, userId),
      readPlayerCoachCards(database, userId),
    ]);
    const facts = [...play.final, ...play.live, ...official];
    const cardTotals = facts.reduce(
      (acc, fact) => ({
        yellowCards: acc.yellowCards + fact.yellowCards,
        redCards: acc.redCards + fact.redCards,
      }),
      { yellowCards: coachCards.yellowCards, redCards: coachCards.redCards },
    );
    const { rating, hasOutcomes } = summarizePlayScoreFromRecords(
      play,
      participation,
      official,
      coachCards,
    );
    return {
      overallRating: rating,
      scoreHasOutcomes: hasOutcomes,
      goalsScored: facts.length ? facts.reduce((total, fact) => total + fact.goals, 0) : null,
      cardTotals,
    };
  };
}
