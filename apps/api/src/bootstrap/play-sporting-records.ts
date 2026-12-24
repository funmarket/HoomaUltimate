import type { PrismaClient } from "@hooma/database";
import {
  readLivePlayerFacts,
  type MatchRecord,
} from "../modules/officiating/application/player-match-records.js";
import { PrismaRefereeBoardStore } from "../modules/officiating/infrastructure/prisma-referee-board.store.js";

/** Private Passport source for Play only. It reads the existing Board and the Events-owned result. */
export function createPlaySportingRecords(database: PrismaClient) {
  const boardStore = new PrismaRefereeBoardStore(database, undefined, undefined, false, true);
  return async (userId: string) => {
    const candidates = await database.officiatingMatch.findMany({
      where: {
        playEvent: { status: "PUBLISHED" },
        playFrozenLineup: { array_contains: [{ userId }] },
        OR: [{ operationalDeadlineAt: { gt: new Date() } }, { reviewDeadlineAt: { not: null } }],
      },
      select: { playEventId: true },
    });
    const active = await Promise.all(
      candidates.flatMap(({ playEventId }) =>
        playEventId ? [readLivePlayerFacts(boardStore, playEventId, userId)] : [],
      ),
    );
    // Read final facts after live snapshots so a concurrent seal replaces a captured live row.
    const final = await database.$queryRaw<MatchRecord[]>`
      SELECT 'play:' || result."eventId" AS "matchId",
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
      WHERE fact."userId" = ${userId} AND fact.role = 'PLAYER'
    `;
    const finalized = new Set(final.map(({ matchId }) => matchId));
    const live = active.flatMap((fact) => {
      if (!fact) return [];
      const matchId = `play:${fact.matchId}`;
      return finalized.has(matchId) ? [] : [{ ...fact, matchId }];
    });
    return { final, live };
  };
}
