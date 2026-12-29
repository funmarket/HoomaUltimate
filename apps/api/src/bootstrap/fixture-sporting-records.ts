import { Prisma, type PrismaClient } from "@hooma/database";
import { readLiveMatchFacts } from "../modules/officiating/application/player-match-records.js";
import type { RefereeBoardStore } from "../modules/officiating/application/referee-board.store.js";
import {
  groupPlayerRecords,
  withSinglePlayerRead,
  type OwnedMatchRecord,
} from "./player-record-batches.js";

/** TeamGame and Tournament twin of the Play reader: existing Boards and owners' adopted results. */
export function createFixtureSportingRecords(
  database: PrismaClient,
  teamBoardStore: RefereeBoardStore,
  tournamentBoardStore: RefereeBoardStore,
) {
  return withSinglePlayerRead(async (userIds) => {
    if (!userIds.length) return groupPlayerRecords([], [], []);
    const user = { userId: { in: [...userIds] } };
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
              { match: { lineup: { some: user }, completedAt: null } },
              { teamGame: { participants: { some: user }, status: "CONFIRMED" } },
            ],
          },
        ],
      },
      select: {
        teamGameId: true,
        tournamentMatchId: true,
        match: { select: { lineup: { where: user, select: { userId: true } } } },
        teamGame: { select: { participants: { where: user, select: { userId: true } } } },
      },
    });
    const active = (
      await Promise.all(
        candidates.map(async (row) => {
          const matchId = row.teamGameId ?? row.tournamentMatchId;
          if (!matchId) return [];
          const participants = new Set(
            (row.teamGame?.participants ?? row.match?.lineup ?? []).map(({ userId }) => userId),
          );
          const current = await readLiveMatchFacts(
            row.teamGameId ? teamBoardStore : tournamentBoardStore,
            matchId,
          );
          return (current?.facts ?? []).flatMap((fact) =>
            fact.role === "PLAYER" && participants.has(fact.userId) ? [{ ...fact, matchId }] : [],
          );
        }),
      )
    ).flat();
    // Read closures after live snapshots and before official facts so seals replace live rows.
    const ids = [...new Set(active.map(({ matchId }) => matchId))];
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
      database.$queryRaw<OwnedMatchRecord[]>`
        SELECT result."gameId" AS "matchId", fact."userId",
               fact.appearance, fact.goals, fact.assists, fact.fouls,
               fact."yellowCards", fact."redCards", fact."playingSeconds"
        FROM "TeamGameOfficialResult" result
        JOIN "TeamGameOfficialFact" fact ON fact."resultId" = result.id
        WHERE fact."userId" IN (${Prisma.join(userIds)})
          AND fact.role = 'PLAYER'
          AND result.revision = (
            SELECT MAX(latest.revision)
            FROM "TeamGameOfficialResult" latest
            WHERE latest."gameId" = result."gameId"
          )
      `,
      database.tournamentConfirmedFact.findMany({
        where: { ...user, role: "PLAYER", match: { completedAt: { not: null } } },
        select: {
          userId: true,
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
    return groupPlayerRecords(userIds, final, active, closed);
  });
}
