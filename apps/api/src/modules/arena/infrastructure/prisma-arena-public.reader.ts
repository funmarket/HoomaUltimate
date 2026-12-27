import type { AthletesSport } from "@hooma/contracts/athletes";
import type { PrismaClient } from "@hooma/database";
import type { ArenaPublicReader } from "../application/arena-public.reader.js";
import { decodeCursor, encodeCursor } from "./arena-cursor.js";

export class PrismaArenaPublicReader implements ArenaPublicReader {
  constructor(private readonly database: PrismaClient) {}

  async listAthletes({ sport, cursor, limit }: Parameters<ArenaPublicReader["listAthletes"]>[0]) {
    const after = cursor ? decodeCursor(cursor) : null;
    if (cursor && !after) return { rows: [], nextCursor: null };
    const found = await this.database.arenaEnrollment.findMany({
      where: {
        withdrawnAt: null,
        shownAt: { not: null },
        ...(sport && { sports: { some: { sport } } }),
        ...(after && {
          OR: [{ shownAt: { lt: after.at } }, { shownAt: after.at, id: { lt: after.id } }],
        }),
      },
      orderBy: [{ shownAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: {
        id: true,
        userId: true,
        nickname: true,
        shownAt: true,
        sports: { select: { sport: true }, orderBy: { sport: "asc" } },
        user: {
          select: {
            arenaAthletePassport: {
              select: { photoMediaId: true, publishedAt: true, cardLinked: true },
            },
          },
        },
      },
    });
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      rows: page.map((row) => ({
        userId: row.userId,
        nickname: row.nickname,
        sports: row.sports.map((one) => one.sport as AthletesSport),
        photoMediaId: row.user.arenaAthletePassport?.photoMediaId ?? null,
        passportOpen: Boolean(
          row.user.arenaAthletePassport?.publishedAt && row.user.arenaAthletePassport.cardLinked,
        ),
      })),
      nextCursor:
        found.length > limit && last?.shownAt ? encodeCursor(last.shownAt, last.id) : null,
    };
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
