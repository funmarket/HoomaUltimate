import type { PrismaClient } from "@hooma/database";
import {
  readLivePlayerFacts,
  type MatchRecord,
} from "../modules/officiating/application/player-match-records.js";
import type { RefereeBoardStore } from "../modules/officiating/application/referee-board.store.js";

/** TeamGame and Tournament twin of the Play reader: the existing Boards and the owners' adopted results. */
export function createFixtureSportingRecords(
  database: PrismaClient,
  teamBoardStore: RefereeBoardStore,
  tournamentBoardStore: RefereeBoardStore,
) {
  return async (userId: string): Promise<{ final: MatchRecord[]; live: MatchRecord[] }> => {
    const candidates = await database.officiatingMatch.findMany({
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
    const active = (
      await Promise.all(
        candidates.map(({ teamGameId, tournamentMatchId }) =>
          teamGameId
            ? readLivePlayerFacts(teamBoardStore, teamGameId, userId)
            : readLivePlayerFacts(tournamentBoardStore, tournamentMatchId!, userId),
        ),
      )
    ).filter((fact) => fact !== null);

    // A fixture can close while its Board is read. Closed fixtures are read after the live snapshots and
    // before the official facts, so a seal replaces the live row and is never missed or counted twice.
    const ids = active.map(({ matchId }) => matchId);
    const closed = new Set(
      ids.length
        ? (
            await Promise.all([
              database.teamGame.findMany({
                where: { id: { in: ids }, status: { not: "CONFIRMED" } },
                select: { id: true },
              }),
              database.tournamentMatch.findMany({
                where: { id: { in: ids }, completedAt: { not: null } },
                select: { id: true },
              }),
            ])
          )
            .flat()
            .map(({ id }) => id)
        : [],
    );
    const [teams, tournaments] = await Promise.all([
      // The latest result revision owns each game.
      database.$queryRaw<MatchRecord[]>`
        SELECT result."gameId" AS "matchId",
               fact.appearance, fact.goals, fact.assists, fact.fouls,
               fact."yellowCards", fact."redCards", fact."playingSeconds"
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
        select: {
          tournamentMatchId: true,
          appearance: true,
          goals: true,
          assists: true,
          fouls: true,
          yellowCards: true,
          redCards: true,
          playingSeconds: true,
        },
      }),
    ]);
    const final = [
      ...teams,
      ...tournaments.map(({ tournamentMatchId, ...fact }) => ({
        ...fact,
        matchId: tournamentMatchId,
      })),
    ];
    for (const { matchId } of final) closed.add(matchId);
    return { final, live: active.filter(({ matchId }) => !closed.has(matchId)) };
  };
}
