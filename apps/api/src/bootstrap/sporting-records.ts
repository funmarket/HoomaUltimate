import type { PrismaClient } from "@hooma/database";
import { summarizePlayScoreFromRecords, readOfficialScoreFacts } from "./play-hooma-score.js";
import { createPlaySportingRecords } from "./play-sporting-records.js";
import { readPlayScoringParticipation } from "../modules/events/infrastructure/prisma-play-scoring-participation.js";
import { goalsFor } from "../modules/officiating/domain/match-clock.js";
import { effectiveMatchEvents } from "../modules/officiating/domain/official-facts.js";
import {
  readLiveMatchFacts,
  readLivePlayerFacts,
  summarizeMatchRecords,
} from "../modules/officiating/application/player-match-records.js";
import type { RefereeBoardStore } from "../modules/officiating/application/referee-board.store.js";
import type { TeamService } from "../modules/teams/application/team.service.js";
import { readPlayerCoachCards } from "../modules/teams/infrastructure/prisma-team-discipline.repository.js";
import type { TournamentService } from "../modules/tournaments/application/tournament.service.js";

export function createSportingRecords(
  database: PrismaClient,
  teamService: TeamService,
  tournamentService: TournamentService,
  teamBoardStore: RefereeBoardStore,
  tournamentBoardStore: RefereeBoardStore,
) {
  const readPlayRecords = createPlaySportingRecords(database);
  const playerMatchRecords = async (userId: string) => {
    const boardCandidates = await database.officiatingMatch.findMany({
      where: {
        AND: [
          {
            OR: [
              { operationalDeadlineAt: { gt: new Date() } },
              { reviewDeadlineAt: { not: null } },
            ],
          },
          {
            OR: [
              { match: { lineup: { some: { userId } }, completedAt: null } },
              { teamGame: { participants: { some: { userId } }, status: "CONFIRMED" } },
            ],
          },
        ],
      },
      select: { teamGameId: true, tournamentMatchId: true },
    });
    const active = await Promise.all(
      boardCandidates.map(({ teamGameId, tournamentMatchId }) =>
        teamGameId
          ? readLivePlayerFacts(teamBoardStore, teamGameId, userId)
          : readLivePlayerFacts(tournamentBoardStore, tournamentMatchId!, userId),
      ),
    );
    const [tournament, games, play, participation, officialScoreFacts, coachCards] =
      await Promise.all([
        tournamentService.confirmedFactsForUser(userId, userId),
        database.teamGameOfficialFact.findMany({
          where: { userId, role: "PLAYER" },
          select: {
            appearance: true,
            goals: true,
            assists: true,
            fouls: true,
            yellowCards: true,
            redCards: true,
            playingSeconds: true,
            result: { select: { gameId: true } },
          },
        }),
        readPlayRecords(userId),
        readPlayScoringParticipation(database, userId),
        readOfficialScoreFacts(database, userId),
        readPlayerCoachCards(database, userId),
      ]);
    const records = summarizeMatchRecords(
      [
        ...tournament
          .filter((fact) => fact.role === "PLAYER")
          .map((fact) => ({ ...fact, matchId: fact.tournamentMatchId })),
        ...games.map((fact) => ({ ...fact, matchId: fact.result.gameId })),
        ...play.final,
      ],
      [...active.filter((fact) => fact !== null), ...play.live],
    );
    const { rating, hasOutcomes } = summarizePlayScoreFromRecords(
      play,
      participation,
      officialScoreFacts,
      coachCards,
    );
    return {
      ...records,
      hoomaScore: rating,
      scoreHasOutcomes: hasOutcomes,
      ...(play.live.length && { provisionalPlay: true }),
    };
  };
  const teamMatchRecords = async (teamId: string, userId: string) => {
    if (!(await teamService.canManageTeamEvents(teamId, userId))) return null;
    const teams = [{ homeTeamId: teamId }, { awayTeamId: teamId }];
    const candidates = await database.teamGame.findMany({
      where: {
        OR: teams,
        status: "CONFIRMED",
        officiatingMatch: {
          OR: [{ operationalDeadlineAt: { gt: new Date() } }, { reviewDeadlineAt: { not: null } }],
        },
      },
      select: { id: true, homeTeamId: true },
    });
    const snapshots = await Promise.all(
      candidates.map(async (game) => ({
        game,
        live: await readLiveMatchFacts(teamBoardStore, game.id),
      })),
    );
    const completed = await database.teamGameOfficialResult.findMany({
      where: { game: { OR: teams, status: "COMPLETED" } },
      select: {
        gameId: true,
        homeScore: true,
        awayScore: true,
        game: { select: { homeTeamId: true, awayTeamId: true } },
        facts: {
          select: { side: true, assists: true, fouls: true, yellowCards: true, redCards: true },
        },
      },
    });
    const ended = new Set(completed.map(({ gameId }) => gameId));
    const totals = {
      liveMatches: 0,
      playedMatches: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      cleanSheets: 0,
      goals: 0,
      assists: 0,
      fouls: 0,
      yellowCards: 0,
      redCards: 0,
    };
    const add = (
      facts: readonly { assists?: number; fouls: number; yellowCards: number; redCards: number }[],
    ) => {
      for (const fact of facts) {
        totals.assists += fact.assists ?? 0;
        totals.fouls += fact.fouls;
        totals.yellowCards += fact.yellowCards;
        totals.redCards += fact.redCards;
      }
    };
    for (const result of completed) {
      const home = result.game.homeTeamId === teamId;
      const scored = home ? result.homeScore : result.awayScore;
      const conceded = home ? result.awayScore : result.homeScore;
      totals.playedMatches++;
      totals.goals += scored;
      if (scored > conceded) totals.wins++;
      else if (scored === conceded) totals.draws++;
      else totals.losses++;
      if (conceded === 0) totals.cleanSheets++;
      add(result.facts.filter((fact) => fact.side === (home ? "HOME" : "AWAY")));
    }
    for (const { game, live } of snapshots) {
      if (!live || ended.has(game.id)) continue;
      const home = game.homeTeamId === teamId;
      totals.liveMatches++;
      totals.goals += home ? live.score.home : live.score.away;
      add(live.facts.filter((fact) => fact.teamEntryId === (home ? "HOME" : "AWAY")));
    }
    return totals;
  };
  const teamGameScore = async (gameId: string, userId: string) => {
    await teamService.game(userId, gameId);
    const game = await database.teamGame.findUniqueOrThrow({
      where: { id: gameId },
      select: { status: true },
    });
    const { board, events } = await teamBoardStore.readBoard(gameId);
    if (!board?.kickedOffAt) return null;
    const timedOut = Boolean(
      board.timedOutAt ||
      (board.operationalDeadlineAt && board.operationalDeadlineAt <= new Date()),
    );
    const result =
      game.status === "COMPLETED"
        ? await database.teamGameOfficialResult.findFirst({
            where: { gameId },
            orderBy: { revision: "desc" },
          })
        : null;
    return {
      status: result
        ? "FINAL"
        : game.status === "ABANDONED"
          ? "INTERRUPTED"
          : board.reviewDeadlineAt
            ? "REVIEW"
            : timedOut
              ? "INTERRUPTED"
              : "LIVE",
      score: result
        ? { home: result.homeScore, away: result.awayScore }
        : goalsFor(effectiveMatchEvents(events)),
    } as const;
  };
  return { playerMatchRecords, teamMatchRecords, teamGameScore };
}
