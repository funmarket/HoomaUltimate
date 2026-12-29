import { Prisma, type PrismaClient } from "@hooma/database";
import { readLiveMatchFacts } from "../modules/officiating/application/player-match-records.js";
import { PrismaRefereeBoardStore } from "../modules/officiating/infrastructure/prisma-referee-board.store.js";
import {
  groupPlayerRecords,
  withSinglePlayerRead,
  type OwnedMatchRecord,
} from "./player-record-batches.js";

/** Play-owned final facts and live board snapshots, shared by single-player and batched score reads. */
export function createPlaySportingRecords(database: PrismaClient) {
  const boardStore = new PrismaRefereeBoardStore(database, undefined, undefined, false, true);
  return withSinglePlayerRead(async (userIds) => {
    if (!userIds.length) return groupPlayerRecords([], [], []);
    const candidates = await database.officiatingMatch.findMany({
      where: {
        playEvent: { status: "PUBLISHED" },
        AND: [
          { OR: userIds.map((userId) => ({ playFrozenLineup: { array_contains: [{ userId }] } })) },
          {
            OR: [
              { operationalDeadlineAt: { gt: new Date() } },
              { reviewDeadlineAt: { not: null } },
            ],
          },
        ],
      },
      select: { playEventId: true, playFrozenLineup: true },
    });
    const active = (
      await Promise.all(
        candidates.map(async ({ playEventId, playFrozenLineup }) => {
          if (!playEventId || !Array.isArray(playFrozenLineup)) return [];
          const participants = new Set(
            playFrozenLineup.flatMap((row) =>
              row &&
              typeof row === "object" &&
              !Array.isArray(row) &&
              typeof row.userId === "string"
                ? [row.userId]
                : [],
            ),
          );
          const current = await readLiveMatchFacts(boardStore, playEventId);
          return (current?.facts ?? []).flatMap((fact) =>
            fact.role === "PLAYER" && participants.has(fact.userId) && userIds.includes(fact.userId)
              ? [{ ...fact, matchId: `play:${playEventId}` }]
              : [],
          );
        }),
      )
    ).flat();
    // A concurrent seal replaces the captured live row; never count both.
    const final = await database.$queryRaw<OwnedMatchRecord[]>`
      SELECT 'play:' || result."eventId" AS "matchId", fact."userId",
             fact.appearance, fact.goals, fact.assists, fact.fouls,
             fact."yellowCards", fact."redCards", fact."playingSeconds"
      FROM "PlayOfficialResult" result
      JOIN "Event" event ON event.id = result."eventId" AND event.status = 'COMPLETED'
      JOIN "OfficiatingReport" report
        ON report.id = result."reportId" AND report.status = 'CONFIRMED'
      CROSS JOIN LATERAL jsonb_to_recordset(result.facts) AS fact(
        "userId" text, role text, appearance boolean, goals integer, assists integer,
        fouls integer, "yellowCards" integer, "redCards" integer, "playingSeconds" integer
      )
      WHERE fact."userId" IN (${Prisma.join(userIds)}) AND fact.role = 'PLAYER'
    `;
    return groupPlayerRecords(userIds, final, active);
  });
}
