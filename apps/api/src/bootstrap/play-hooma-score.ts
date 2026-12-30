import type { PrismaClient } from "@hooma/database";
import { summarizePlayHoomaScore } from "../modules/events/domain/play-hooma-score.js";
import { readPlayScoringParticipationBatch } from "../modules/events/infrastructure/prisma-play-scoring-participation.js";
import { readPlayerCoachCardsBatch } from "../modules/teams/infrastructure/prisma-team-discipline.repository.js";
import type { RefereeBoardStore } from "../modules/officiating/application/referee-board.store.js";
import { createFixtureSportingRecords } from "./fixture-sporting-records.js";
import { createPlaySportingRecords } from "./play-sporting-records.js";
import { withSinglePlayerRead } from "./player-record-batches.js";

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
  return withSinglePlayerRead(async (ids) => {
    const userIds = [...new Set(ids)];
    const [plays, fixturesById, participationById, coachCardsById, activeDays] = await Promise.all([
      readPlayRecords.many(userIds),
      readFixtureRecords.many(userIds),
      readPlayScoringParticipationBatch(database, userIds),
      readPlayerCoachCardsBatch(database, userIds),
      database.userActiveDay.groupBy({
        by: ["userId"],
        where: { userId: { in: userIds } },
        _count: { _all: true },
      }),
    ]);
    const activity = new Map(activeDays.map((row) => [row.userId, row._count._all]));
    return new Map(
      userIds.map((userId) => {
        const play = plays.get(userId)!;
        const fixtures = fixturesById.get(userId)!;
        const coachCards = coachCardsById.get(userId)!;
        return [
          userId,
          {
            play,
            fixtures,
            coachCards,
            ...summarizePlayScoreFromRecords(
              play,
              participationById.get(userId)!,
              [...fixtures.final, ...fixtures.live],
              coachCards,
              activity.get(userId) ?? 0,
            ),
          },
        ];
      }),
    );
  });
}

export function createPlayHoomaScoreReader(read: ReturnType<typeof createPlayerSportingRead>) {
  const project = ({
    play,
    fixtures,
    coachCards,
    rating,
    hasOutcomes,
  }: Awaited<ReturnType<typeof read>>) => {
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
  return withSinglePlayerRead(
    async (ids) =>
      new Map([...(await read.many(ids))].map(([id, records]) => [id, project(records)])),
  );
}
