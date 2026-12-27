import type { AthletesSport } from "@hooma/contracts/athletes";
import { ARENA_RULE_SET_IDS, arenaRules } from "@hooma/contracts/arena";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { ArenaPublicReader } from "../application/arena-public.reader.js";
import { decodeCursor, encodeCursor } from "./arena-cursor.js";

/** Everything a Gladiator card shows of an athlete that Arena owns. */
const CARD = {
  userId: true,
  nickname: true,
  sports: { select: { sport: true }, orderBy: { sport: "asc" } },
  user: {
    select: {
      arenaAthletePassport: {
        select: { photoMediaId: true, publishedAt: true, cardLinked: true },
      },
    },
  },
} satisfies Prisma.ArenaEnrollmentSelect;

const cardOf = (row: Prisma.ArenaEnrollmentGetPayload<{ select: typeof CARD }>) => ({
  userId: row.userId,
  nickname: row.nickname,
  sports: row.sports.map((one) => one.sport as AthletesSport),
  photoMediaId: row.user.arenaAthletePassport?.photoMediaId ?? null,
  passportOpen: Boolean(
    row.user.arenaAthletePassport?.publishedAt && row.user.arenaAthletePassport.cardLinked,
  ),
});

const SHOWN = { withdrawnAt: null, shownAt: { not: null } } as const;
/** A result everyone may know: both made it public, and it is confirmed. */
const PUBLIC_RESULT = {
  visibility: "PUBLIC",
  status: "COMPLETED",
  resultProposals: { some: { status: "CONFIRMED" } },
} satisfies Prisma.ArenaChallengeWhereInput;
/** Where the lower score wins. */
const TIMED = ARENA_RULE_SET_IDS.filter((ruleSet) => arenaRules(ruleSet).measure === "TIME");

export class PrismaArenaPublicReader implements ArenaPublicReader {
  constructor(private readonly database: PrismaClient) {}

  async listAthletes({
    sport,
    search,
    cursor,
    limit,
  }: Parameters<ArenaPublicReader["listAthletes"]>[0]) {
    const after = cursor ? decodeCursor(cursor) : null;
    if (cursor && !after) return { rows: [], nextCursor: null };
    const found = await this.database.arenaEnrollment.findMany({
      where: {
        ...SHOWN,
        ...(sport && { sports: { some: { sport } } }),
        AND: [
          search
            ? {
                OR: [
                  { userId: { in: [...search.userIds] } },
                  { nickname: { contains: search.text, mode: "insensitive" } },
                ],
              }
            : {},
          after
            ? { OR: [{ shownAt: { lt: after.at } }, { shownAt: after.at, id: { lt: after.id } }] }
            : {},
        ],
      },
      orderBy: [{ shownAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: { ...CARD, id: true, shownAt: true },
    });
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      rows: page.map(cardOf),
      nextCursor:
        found.length > limit && last?.shownAt ? encodeCursor(last.shownAt, last.id) : null,
    };
  }

  async listWinners({ since, limit }: Parameters<ArenaPublicReader["listWinners"]>[0]) {
    const totals = await this.database.$queryRaw<
      { userId: string; wins: number; losses: number; played: number }[]
    >(Prisma.sql`
      WITH result AS (
        SELECT DISTINCT ON (c."id")
          c."challengerUserId", c."challengedUserId",
          COALESCE(p."respondedAt", p."createdAt") AS "at",
          SIGN(p."challengerRepetitions" - p."challengedRepetitions")
            * CASE WHEN c."ruleSet"::text IN (${Prisma.join(TIMED)}) THEN -1 ELSE 1 END AS "lead"
        FROM "ArenaChallenge" c
        JOIN "ArenaChallengeResultProposal" p
          ON p."challengeId" = c."id" AND p."status" = 'CONFIRMED'
        WHERE c."visibility" = 'PUBLIC' AND c."status" = 'COMPLETED'
        ORDER BY c."id", p."revision" DESC
      ), side AS (
        SELECT "challengerUserId" AS "userId", "lead", "at" FROM result
        UNION ALL
        SELECT "challengedUserId", -"lead", "at" FROM result
      )
      SELECT s."userId",
        COUNT(*) FILTER (WHERE s."lead" > 0)::int AS "wins",
        COUNT(*) FILTER (WHERE s."lead" < 0)::int AS "losses",
        COUNT(*)::int AS "played"
      FROM side s
      JOIN "ArenaEnrollment" e
        ON e."userId" = s."userId" AND e."withdrawnAt" IS NULL AND e."shownAt" IS NOT NULL
      ${since ? Prisma.sql`WHERE s."at" >= ${since}` : Prisma.empty}
      GROUP BY s."userId"
      HAVING COUNT(*) FILTER (WHERE s."lead" > 0) > 0
      ORDER BY COUNT(*) FILTER (WHERE s."lead" > 0)::numeric / COUNT(*) DESC, "wins" DESC, s."userId"
      LIMIT ${limit}
    `);
    const found = await this.database.arenaEnrollment.findMany({
      where: { ...SHOWN, userId: { in: totals.map(({ userId }) => userId) } },
      select: CARD,
    });
    const cards = new Map(found.map((row) => [row.userId, cardOf(row)]));
    return totals.flatMap((total) => {
      const card = cards.get(total.userId);
      return card ? [{ ...card, ...total }] : [];
    });
  }

  async listUnranked(limit: number) {
    const found = await this.database.arenaEnrollment.findMany({
      where: {
        ...SHOWN,
        user: {
          arenaChallengesCreated: { none: PUBLIC_RESULT },
          arenaChallengesReceived: { none: PUBLIC_RESULT },
        },
      },
      orderBy: [{ shownAt: "desc" }, { id: "desc" }],
      take: limit,
      select: CARD,
    });
    return found.map(cardOf);
  }

  async listPassports({
    sport,
    country,
    open,
    search,
    cursor,
    limit,
  }: Parameters<ArenaPublicReader["listPassports"]>[0]) {
    const after = cursor ? decodeCursor(cursor) : null;
    if (cursor && !after) return { rows: [], nextCursor: null };
    const holds = search && ({ contains: search.text, mode: "insensitive" } as const);
    const found = await this.database.arenaAthletePassport.findMany({
      where: {
        publishedAt: { not: null },
        ...(sport && { sports: { has: sport } }),
        ...(country && { country }),
        ...(open && { openToOpportunities: true }),
        AND: [
          holds && search
            ? { OR: [{ userId: { in: [...search.userIds] } }, { club: holds }, { city: holds }] }
            : {},
          after
            ? {
                OR: [
                  { publishedAt: { lt: after.at } },
                  { publishedAt: after.at, userId: { lt: after.id } },
                ],
              }
            : {},
        ],
      },
      orderBy: [{ publishedAt: "desc" }, { userId: "desc" }],
      take: limit + 1,
      select: {
        userId: true,
        sports: true,
        disciplines: true,
        city: true,
        country: true,
        level: true,
        openToOpportunities: true,
        photoMediaId: true,
        publishedAt: true,
      },
    });
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      // `publishedAt` only places the cursor; it is not part of an athlete's row.
      rows: page.map(({ publishedAt, sports, ...row }) => {
        void publishedAt;
        return { ...row, sports: sports as AthletesSport[] };
      }),
      nextCursor:
        found.length > limit && last?.publishedAt
          ? encodeCursor(last.publishedAt, last.userId)
          : null,
    };
  }

  async publishedAmong(userIds: readonly string[]) {
    const found = await this.database.arenaAthletePassport.findMany({
      where: { userId: { in: [...userIds] }, publishedAt: { not: null } },
      select: { userId: true },
    });
    return found.map(({ userId }) => userId);
  }

  async listChallenges({
    ruleSet,
    cursor,
    limit,
  }: Parameters<ArenaPublicReader["listChallenges"]>[0]) {
    const after = cursor ? decodeCursor(cursor) : null;
    if (cursor && !after) return { rows: [], nextCursor: null };
    const found = await this.database.arenaChallenge.findMany({
      where: {
        visibility: "PUBLIC",
        status: { in: ["ACCEPTED", "RESULT_PENDING", "COMPLETED"] },
        respondedAt: { not: null },
        ...(ruleSet && { ruleSet }),
        ...(after && {
          OR: [{ respondedAt: { lt: after.at } }, { respondedAt: after.at, id: { lt: after.id } }],
        }),
      },
      orderBy: [{ respondedAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: {
        id: true,
        ruleSet: true,
        amount: true,
        status: true,
        respondedAt: true,
        crowdWinnerUserId: true,
        challengerUserId: true,
        challengedUserId: true,
        challenger: { select: { arenaEnrollment: { select: { nickname: true } } } },
        challenged: { select: { arenaEnrollment: { select: { nickname: true } } } },
        resultProposals: {
          where: { status: "CONFIRMED" },
          select: { challengerScore: true, challengedScore: true },
          orderBy: { revision: "desc" },
          take: 1,
        },
      },
    });
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      rows: page.map((row) => ({
        id: row.id,
        ruleSet: row.ruleSet,
        amount: row.amount,
        challenger: {
          userId: row.challengerUserId,
          nickname: row.challenger.arenaEnrollment?.nickname ?? null,
        },
        challenged: {
          userId: row.challengedUserId,
          nickname: row.challenged.arenaEnrollment?.nickname ?? null,
        },
        result: row.status === "COMPLETED" ? (row.resultProposals[0] ?? null) : null,
        crowdWinner:
          row.crowdWinnerUserId === null
            ? null
            : row.crowdWinnerUserId === row.challengerUserId
              ? ("CHALLENGER" as const)
              : ("CHALLENGED" as const),
      })),
      nextCursor:
        found.length > limit && last?.respondedAt ? encodeCursor(last.respondedAt, last.id) : null,
    };
  }
}
