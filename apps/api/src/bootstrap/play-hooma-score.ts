import type { PrismaClient } from "@hooma/database";
import { summarizePlayHoomaScore } from "../modules/events/domain/play-hooma-score.js";
import { readPlayScoringParticipation } from "../modules/events/infrastructure/prisma-play-scoring-participation.js";
import { readPlayerCoachCards } from "../modules/teams/infrastructure/prisma-team-discipline.repository.js";
import type { RefereeBoardStore } from "../modules/officiating/application/referee-board.store.js";
import { createFixtureSportingRecords } from "./fixture-sporting-records.js";
import { createPlaySportingRecords } from "./play-sporting-records.js";

export function summarizePlayScoreFromRecords(
  play: Awaited<ReturnType<ReturnType<typeof createPlaySportingRecords>>>,
  participation: { organized: number; attended: number; noShows: number },
  official: readonly { goals: number; yellowCards: number; redCards: number }[] = [],
  coachCards?: { scoringYellowCards: number; redCards: number },
  activeDays = 0,
) {
  return summarizePlayHoomaScore(
    [...play.final, ...play.live, ...official],
    participation,
    coachCards,
    activeDays,
  );
}

export function calculatePlayScoreFromRecords(
  ...args: Parameters<typeof summarizePlayScoreFromRecords>
) {
  return summarizePlayScoreFromRecords(...args).rating;
}

/** One effective read for the public Player Card and the private Passport: official facts, then live ones. */
export function createPlayerSportingRead(
  database: PrismaClient,
  teamBoardStore: RefereeBoardStore,
  tournamentBoardStore: RefereeBoardStore,
) {
  const readPlayRecords = createPlaySportingRecords(database);
  const readFixtureRecords = createFixtureSportingRecords(
    database,
    teamBoardStore,
    tournamentBoardStore,
  );
  return async (userId: string) => {
    const [play, fixtures, participation, coachCards, activeDays] = await Promise.all([
      readPlayRecords(userId),
      readFixtureRecords(userId),
      readPlayScoringParticipation(database, userId),
      readPlayerCoachCards(database, userId),
      database.userActiveDay.count({ where: { userId } }),
    ]);
    return {
      play,
      fixtures,
      coachCards,
      ...summarizePlayScoreFromRecords(
        play,
        participation,
        [...fixtures.final, ...fixtures.live],
        coachCards,
        activeDays,
      ),
    };
  };
}

export function createPlayHoomaScoreReader(read: ReturnType<typeof createPlayerSportingRead>) {
  return async (userId: string) => {
    const { play, fixtures, coachCards, rating, hasOutcomes } = await read(userId);
    const facts = [...play.final, ...play.live, ...fixtures.final, ...fixtures.live];
    const cardTotals = facts.reduce(
      (acc, fact) => ({
        yellowCards: acc.yellowCards + fact.yellowCards,
        redCards: acc.redCards + fact.redCards,
      }),
      { yellowCards: coachCards.yellowCards, redCards: coachCards.redCards },
    );
    return {
      overallRating: rating,
      scoreHasOutcomes: hasOutcomes,
      goalsScored: facts.length ? facts.reduce((total, fact) => total + fact.goals, 0) : null,
      cardTotals,
    };
  };
}
