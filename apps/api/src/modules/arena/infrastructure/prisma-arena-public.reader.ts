import type { AthletesSport } from "@hooma/contracts/athletes";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  ArenaPublicChallengeRecord,
  ArenaPublicReader,
} from "../application/arena-public.reader.js";
import { decodeCursor, encodeCursor } from "./arena-cursor.js";

/** Everything a Gladiator card shows of an athlete that Arena owns. */
const CARD = {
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
} satisfies Prisma.ArenaEnrollmentSelect;

const cardOf = (row: Prisma.ArenaEnrollmentGetPayload<{ select: typeof CARD }>) => ({
  userId: row.userId,
  nickname: row.nickname,
  sports: row.sports.map((one) => one.sport as AthletesSport),
  photoMediaId: row.user.arenaAthletePassport?.photoMediaId ?? null,
  cardOpen: row.shownAt !== null,
  passportOpen: Boolean(
    row.user.arenaAthletePassport?.publishedAt && row.user.arenaAthletePassport.cardLinked,
  ),
});

const SHOWN = { withdrawnAt: null, shownAt: { not: null } } as const;
/** A result everyone may know: both made it public, and it was decided. */
const PUBLIC_RESULT = {
  visibility: "PUBLIC",
  status: "COMPLETED",
  resolution: { not: "NO_RESULT" },
  resolvedAt: { not: null },
} satisfies Prisma.ArenaChallengeWhereInput;

const PUBLIC_CHALLENGE = {
  resultProposals: {
    where: { status: "CONFIRMED" },
    select: { challengerScore: true, challengedScore: true },
    orderBy: { revision: "desc" },
    take: 1,
  },
} satisfies Prisma.ArenaChallengeInclude;

/** Only what everyone may know, never the place. */
function publicChallenge(
  row: Prisma.ArenaChallengeGetPayload<{ include: typeof PUBLIC_CHALLENGE }>,
): ArenaPublicChallengeRecord {
  const over = row.status === "COMPLETED";
  return {
    id: row.id,
    ruleSet: row.ruleSet,
    amount: row.amount,
    decidedBy: row.decidedBy,
    state: over ? "COMPLETED" : "ACCEPTED",
    startsAt: row.decidedBy === "CROWD" ? row.startsAt : null,
    title: row.title,
    winRule: row.winRule,
    rules: row.rules,
    challengerUserId: row.challengerUserId,
    challengedUserId: row.challengedUserId,
    resolution: row.resolution,
    winner: !row.winnerUserId
      ? null
      : row.winnerUserId === row.challengerUserId
        ? "CHALLENGER"
        : "CHALLENGED",
    result: over ? (row.resultProposals[0] ?? null) : null,
    tally:
      row.challengerVotes !== null && row.challengedVotes !== null
        ? { challenger: row.challengerVotes, challenged: row.challengedVotes }
        : null,
  };
}

type PublicTotals = { userId: string; wins: number; losses: number; played: number };

/** Wins, losses and all public results by athlete; the caller narrows and groups them. */
const publicTotals = (since: Date | null) => Prisma.sql`
  WITH result AS (
    SELECT "challengerUserId", "challengedUserId", "crowdWinnerUserId" AS "winner"
    FROM "ArenaChallenge"
    WHERE "visibility" = 'PUBLIC' AND "status" = 'COMPLETED' AND "resolution" <> 'NO_RESULT'
      ${since ? Prisma.sql`AND "resolvedAt" >= ${since}` : Prisma.empty}
  ), side AS (
    SELECT "challengerUserId" AS "userId", "winner" FROM result
    UNION ALL
    SELECT "challengedUserId", "winner" FROM result
  )
  SELECT s."userId",
    COUNT(*) FILTER (WHERE s."winner" = s."userId")::int AS "wins",
    COUNT(*) FILTER (WHERE s."winner" <> s."userId")::int AS "losses",
    COUNT(*)::int AS "played"
  FROM side s
`;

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
      select: { ...CARD, id: true },
    });
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      rows: page.map(cardOf),
      nextCursor:
        found.length > limit && last?.shownAt ? encodeCursor(last.shownAt, last.id) : null,
    };
  }

  async findAthlete(userId: string) {
    const row = await this.database.arenaEnrollment.findFirst({
      where: { ...SHOWN, userId },
      select: CARD,
    });
    return row && cardOf(row);
  }

  async readRecords(userIds: readonly string[]) {
    if (!userIds.length) return [];
    const [found, totals] = await Promise.all([
      this.database.arenaEnrollment.findMany({
        where: { withdrawnAt: null, userId: { in: [...userIds] } },
        select: CARD,
      }),
      this.database.$queryRaw<PublicTotals[]>(Prisma.sql`
        ${publicTotals(null)}
        WHERE s."userId" IN (${Prisma.join([...userIds])})
        GROUP BY s."userId"
      `),
    ]);
    const none = { wins: 0, losses: 0, played: 0 };
    return found.map((row) => ({
      ...cardOf(row),
      ...(totals.find(({ userId }) => userId === row.userId) ?? none),
    }));
  }

  async listWinners({ since, limit }: Parameters<ArenaPublicReader["listWinners"]>[0]) {
    const totals = await this.database.$queryRaw<PublicTotals[]>(Prisma.sql`
      ${publicTotals(since)}
      JOIN "ArenaEnrollment" e
        ON e."userId" = s."userId" AND e."withdrawnAt" IS NULL AND e."shownAt" IS NOT NULL
      GROUP BY s."userId"
      HAVING COUNT(*) FILTER (WHERE s."winner" = s."userId") > 0
      ORDER BY COUNT(*) FILTER (WHERE s."winner" = s."userId")::numeric / COUNT(*) DESC, "wins" DESC, s."userId"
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
    state,
    cursor,
    limit,
  }: Parameters<ArenaPublicReader["listChallenges"]>[0]) {
    const after = cursor ? decodeCursor(cursor) : null;
    if (cursor && !after) return { rows: [], nextCursor: null };
    const agreed = {
      visibility: "PUBLIC",
      status: { in: ["ACCEPTED", "RESULT_PENDING"] },
    } satisfies Prisma.ArenaChallengeWhereInput;
    const at = state === "COMPLETED" ? "resolvedAt" : "respondedAt";
    const found = await this.database.arenaChallenge.findMany({
      where: {
        hiddenAt: null,
        ...(ruleSet && { ruleSet }),
        AND: [
          state === "COMPLETED"
            ? PUBLIC_RESULT
            : state === "ACCEPTED"
              ? agreed
              : { OR: [agreed, PUBLIC_RESULT] },
          { [at]: { not: null } },
          after
            ? { OR: [{ [at]: { lt: after.at } }, { [at]: after.at, id: { lt: after.id } }] }
            : {},
        ],
      },
      orderBy: [{ [at]: "desc" }, { id: "desc" }],
      take: limit + 1,
      include: PUBLIC_CHALLENGE,
    });
    const page = found.slice(0, limit);
    const last = page.at(-1);
    const lastAt = last?.[at];
    return {
      rows: page.map(publicChallenge),
      nextCursor: found.length > limit && last && lastAt ? encodeCursor(lastAt, last.id) : null,
    };
  }
}
