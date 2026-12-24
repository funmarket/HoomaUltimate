import { Prisma, type PrismaClient } from "@hooma/database";
import { RefereeBoardService } from "../modules/officiating/application/referee-board.service.js";
import { PrismaTournamentRepository } from "../modules/tournaments/infrastructure/prisma-tournament.repository.js";
import { fixtureOfficiationGuard } from "./referee-board-ports.js";
import { teamGameRefereeBoard } from "./team-game-referee-board.js";
import { playRefereeBoard } from "./play-referee-board.js";
import { privateRefereeBoard } from "./private-referee-board.js";
import { createTournamentBoardStore } from "./tournament-board-store.js";

/** Scheduled entry point. All writes use the same stores and result writers as the referee. */
export async function expireRefereeBoards(
  database: PrismaClient,
  cutoff = new Date(),
): Promise<number> {
  const play = playRefereeBoard(database);
  const teams = teamGameRefereeBoard(database, false).service;
  const privateFixtures = privateRefereeBoard(database).service;
  const tournaments = new RefereeBoardService(
    createTournamentBoardStore(
      database,
      new PrismaTournamentRepository(database, fixtureOfficiationGuard()),
    ),
    { load: async () => null },
  );
  let closed = 0;
  let cursor: string | undefined;
  const errors: unknown[] = [];
  for (;;) {
    const candidates = await database.officiatingMatch.findMany({
      where: {
        AND: [
          {
            OR: [
              {
                phase: "ET_HALF_TIME",
                extraTimeHalfTimeEndsAt: { lte: cutoff },
              },
              {
                operationalDeadlineAt: { lte: cutoff },
                timedOutAt: null,
                phase: { not: "FULL_TIME" },
              },
              {
                reviewDeadlineAt: { lte: cutoff },
                phase: "FULL_TIME",
                report: { status: "SUBMITTED" },
                OR: [
                  { playEventId: { not: null } },
                  { teamGameId: { not: null } },
                  { privateFixtureId: { not: null } },
                  { match: { tournament: { competition: "LEAGUE" } } },
                  {
                    report: {
                      NOT: {
                        homeScore: {
                          equals: database.officiatingReport.fields.awayScore,
                        },
                      },
                    },
                  },
                  {
                    report: {
                      homePenalties: { not: null },
                      awayPenalties: { not: null },
                    },
                  },
                  { report: { advancementMethod: { not: null } } },
                ],
              },
              {
                knockoutDecisionDeadlineAt: { lte: cutoff },
                extraTimeStartedAt: null,
                reviewDeadlineAt: null,
                phase: "FULL_TIME",
                match: { tournament: { competition: "KNOCKOUT" } },
              },
              {
                phase: "FULL_TIME",
                shootoutLedger: { not: Prisma.DbNull },
                lastShootoutActivityAt: {
                  lte: new Date(cutoff.getTime() - 30 * 60 * 1000),
                },
                shootoutInterruptedAt: null,
              },
            ],
          },
          {
            OR: [
              { playEvent: { status: "PUBLISHED" } },
              { teamGame: { status: "CONFIRMED" } },
              { privateFixture: { completedAt: null } },
              {
                match: {
                  completedAt: null,
                  tournament: { status: "IN_PROGRESS" },
                },
              },
            ],
          },
        ],
        ...(cursor && { id: { gt: cursor } }),
      },
      select: {
        id: true,
        teamGameId: true,
        privateFixtureId: true,
        playEventId: true,
        match: {
          select: {
            id: true,
            tournamentId: true,
            tournament: { select: { competition: true } },
          },
        },
      },
      orderBy: { id: "asc" },
      take: 100,
    });
    for (const board of candidates) {
      try {
        const expired = board.playEventId
          ? await play.expire({ type: "PLAY", eventId: board.playEventId }, cutoff)
          : board.privateFixtureId
            ? await privateFixtures.expire(
                { type: "PRIVATE", fixtureId: board.privateFixtureId },
                cutoff,
              )
            : board.teamGameId
              ? await teams.expire({ type: "TEAM_GAME", gameId: board.teamGameId }, cutoff)
              : board.match &&
                (await tournaments.expire(
                  {
                    type: "TOURNAMENT",
                    tournamentId: board.match.tournamentId,
                    matchId: board.match.id,
                  },
                  cutoff,
                  board.match.tournament.competition,
                ));
        if (expired) closed++;
      } catch (error) {
        // A single refused result must not prevent other games from closing.
        errors.push(error);
      }
    }
    if (candidates.length < 100) break;
    cursor = candidates.at(-1)!.id;
  }
  if (errors.length) throw new AggregateError(errors, "Some Referee Cards could not be finalized");
  return closed;
}
