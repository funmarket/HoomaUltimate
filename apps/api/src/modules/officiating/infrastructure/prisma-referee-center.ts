import type {
  RefereeCenterLifecycle,
  RefereeCenterPageData,
  RefereeCenterQuery,
  RefereeFixtureContext,
} from "@hooma/contracts/officiating";
import { Prisma, type PrismaClient } from "@hooma/database";
import { z } from "zod";

const cursorSchema = z
  .object({
    priority: z.number().int().min(0).max(4),
    scheduledAt: z.string().datetime().nullable(),
    id: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .max(64),
  })
  .strict();

type CenterRow = {
  id: string;
  priority: number;
  tournamentId: string | null;
  tournamentMatchId: string | null;
  privateFixtureId: string | null;
  playEventId: string | null;
  teamGameId: string | null;
  lifecycle: RefereeCenterLifecycle;
  scheduledAt: Date | null;
  confirmedAt: Date | null;
  title: string | null;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeName: string | null;
  awayName: string | null;
  homeBadgeUrl: string | null;
  awayBadgeUrl: string | null;
  venueLabel: string | null;
};

type TeamIdentity = { id: string; name: string; badgeUrl: string | null };

function contextOf(row: CenterRow): RefereeFixtureContext {
  if (row.tournamentId && row.tournamentMatchId) {
    return { type: "TOURNAMENT", tournamentId: row.tournamentId, matchId: row.tournamentMatchId };
  }
  if (row.teamGameId) return { type: "TEAM_GAME", gameId: row.teamGameId };
  if (row.playEventId) return { type: "PLAY", eventId: row.playEventId };
  if (row.privateFixtureId) return { type: "PRIVATE", fixtureId: row.privateFixtureId };
  throw new Error("Referee Center row has no canonical fixture");
}

/** One read across existing contexts. No extra fixture table, clock, claims, or result writer. */
function scopedFixtures(viewerId: string) {
  return Prisma.sql`
    WITH allowed AS (
      SELECT assignment."officiatingMatchId" AS id, assignment.status
      FROM "OfficiatingAssignment" assignment
      JOIN "OfficiatingMatch" assigned_board ON assigned_board.id = assignment."officiatingMatchId"
      WHERE assignment."officialUserId" = ${viewerId} AND assignment.status IN ('PENDING', 'ACTIVE')
        AND assigned_board."privateFixtureId" IS NULL
      UNION ALL
      SELECT private_board.id, 'ACTIVE'::"OfficiatingAssignmentStatus" AS status
      FROM "OfficiatingPrivateFixture" owned
      JOIN "OfficiatingMatch" private_board ON private_board."privateFixtureId" = owned.id
      WHERE owned."ownerUserId" = ${viewerId}
    ), scoped AS (
      SELECT b.id, b."tournamentMatchId", b."teamGameId", b."playEventId", b."privateFixtureId",
        tm."tournamentId", COALESCE(tm."scheduledAt", tg."scheduledAt", pe."startsAt", pf."scheduledAt") AS "scheduledAt",
        COALESCE(tm.venue->>'name', tm.venue->>'address', tm."venueLabel", tg_place.name, tg."venueName", tg."address", pe."venueName", pe."address") AS "venueLabel",
        pe.title,
        COALESCE(he."teamId", tg."homeTeamId") AS "homeTeamId",
        COALESCE(ae."teamId", tg."awayTeamId") AS "awayTeamId",
        COALESCE(pf."homeName", ht.name) AS "homeName",
        COALESCE(pf."awayName", away_team.name) AS "awayName",
        pf."homeBadgeUrl", pf."awayBadgeUrl",
        CASE WHEN rr.status = 'CONFIRMED' AND rr."submittedByUserId" = ${viewerId}
          THEN rr."confirmedAt" END AS "confirmedAt",
        CASE
          WHEN rr.status = 'CONFIRMED' OR pf."completedAt" IS NOT NULL OR tm."completedAt" IS NOT NULL
            OR tg.status IN ('COMPLETED', 'ABANDONED', 'CANCELLED')
            OR cup.status IN ('COMPLETED', 'CANCELLED')
            OR pe.status <> 'PUBLISHED' THEN 'COMPLETED'
          WHEN mine.status = 'PENDING' THEN 'INVITED'
          WHEN b."kickedOffAt" IS NOT NULL
            AND (b.phase <> 'FULL_TIME' OR b."knockoutDecisionDeadlineAt" IS NOT NULL) THEN 'LIVE'
          WHEN b.phase = 'FULL_TIME' AND pe.id IS NOT NULL THEN 'COMPLETED'
          WHEN b.phase = 'FULL_TIME' THEN 'AWAITING_REPORT'
          ELSE 'UPCOMING'
        END AS lifecycle
      FROM allowed mine
      JOIN "OfficiatingMatch" b ON b.id = mine.id
      LEFT JOIN "OfficiatingReport" rr ON rr."officiatingMatchId" = b.id
      LEFT JOIN "OfficiatingPrivateFixture" pf ON pf.id = b."privateFixtureId"
      LEFT JOIN "TournamentMatch" tm ON tm.id = b."tournamentMatchId"
      LEFT JOIN "Tournament" cup ON cup.id = tm."tournamentId"
      LEFT JOIN "TournamentEntry" he ON he.id = tm."homeEntryId"
      LEFT JOIN "TournamentEntry" ae ON ae.id = tm."awayEntryId"
      LEFT JOIN "TeamGame" tg ON tg.id = b."teamGameId"
      LEFT JOIN "Place" tg_place ON tg_place.id = tg."placeId"
      LEFT JOIN "TeamGameOfficiatingAgreement" ga ON ga."gameId" = tg.id
      LEFT JOIN "Team" ht ON ht.id = tg."homeTeamId"
      LEFT JOIN "Team" away_team ON away_team.id = tg."awayTeamId"
      LEFT JOIN "Event" pe ON pe.id = b."playEventId"
      WHERE b."privateFixtureId" IS NOT NULL
        OR ((tg.id IS NULL OR (tg.kind = 'CHALLENGE' AND tg."challengeId" IS NOT NULL
            AND ga."refereeUserId" = ${viewerId}))
          AND (
          mine.status = 'ACTIVE' OR (b.enabled AND b.phase = 'READY' AND b."kickedOffAt" IS NULL
            AND (cup.id IS NULL OR cup.status = 'IN_PROGRESS')
            AND (tg.id IS NULL OR tg.status = 'CONFIRMED')
            AND (pe.id IS NULL OR pe.status = 'PUBLISHED'))
        ))
    )`;
}

export class PrismaRefereeCenter {
  constructor(
    private readonly db: PrismaClient,
    private readonly publicTeams: (
      teamIds: readonly string[],
    ) => Promise<ReadonlyArray<TeamIdentity>>,
  ) {}

  async list(viewerId: string, query: RefereeCenterQuery): Promise<RefereeCenterPageData> {
    const base = scopedFixtures(viewerId);
    const cursor = query.cursor ? cursorSchema.parse(decodeCursor(query.cursor)) : null;
    const priority =
      query.destination === "desk"
        ? Prisma.sql`CASE lifecycle WHEN 'LIVE' THEN 0 WHEN 'AWAITING_REPORT' THEN 1
        WHEN 'INVITED' THEN 2 WHEN 'UPCOMING' THEN 3 ELSE 4 END`
        : Prisma.sql`0`;
    const filters: Prisma.Sql[] = [];
    if (query.destination === "desk") filters.push(Prisma.sql`lifecycle <> 'COMPLETED'`);
    if (query.destination === "calendar" && query.from && query.until) {
      filters.push(
        Prisma.sql`lifecycle <> 'INVITED' AND "scheduledAt" >= (${query.from}::timestamptz AT TIME ZONE 'UTC')
          AND "scheduledAt" < (${query.until}::timestamptz AT TIME ZONE 'UTC')`,
      );
    }
    if (query.destination === "record") filters.push(Prisma.sql`"confirmedAt" IS NOT NULL`);
    if (query.lifecycle) filters.push(Prisma.sql`lifecycle = ${query.lifecycle}`);
    // Prisma stores these fixture timestamps in UTC without a zone. Normalize the cursor explicitly.
    if (cursor) {
      filters.push(Prisma.sql`(priority, COALESCE("scheduledAt", 'infinity'::timestamp), id)
        > (${cursor.priority}, COALESCE((${cursor.scheduledAt}::timestamptz AT TIME ZONE 'UTC'), 'infinity'::timestamp), ${cursor.id})`);
    }
    const where = filters.length
      ? Prisma.sql`WHERE ${Prisma.join(filters, " AND ")}`
      : Prisma.empty;
    const rows = await this.db.$queryRaw<CenterRow[]>`
      ${base}, ranked AS (SELECT scoped.*, ${priority} AS priority FROM scoped)
      SELECT * FROM ranked ${where}
      ORDER BY priority ASC, "scheduledAt" ASC NULLS LAST, id ASC
      LIMIT ${query.limit + 1}`;
    const page = rows.slice(0, query.limit);
    const ids = new Set(
      page
        .flatMap((row) => [row.homeTeamId, row.awayTeamId])
        .filter((id): id is string => id !== null),
    );
    const [teams, referee] = await Promise.all([
      this.publicTeams([...ids]),
      query.destination === "desk"
        ? this.db.user.findFirst({
            where: { id: viewerId, identities: { has: "REFEREE" }, presentation: { isNot: null } },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);
    const identities = new Map(teams.map((team) => [team.id, team]));
    const side = (teamId: string | null, name: string | null, badgeUrl: string | null) => {
      const team = teamId ? identities.get(teamId) : undefined;
      return team ? { name: team.name, badgeUrl: team.badgeUrl } : name ? { name, badgeUrl } : null;
    };
    const last = page.at(-1);
    const [record] =
      query.destination === "record"
        ? await this.db.$queryRaw<{ competitionReports: number; privateReports: number }[]>`
          ${base} SELECT
            COUNT(*) FILTER (WHERE "privateFixtureId" IS NULL)::integer AS "competitionReports",
            COUNT(*) FILTER (WHERE "privateFixtureId" IS NOT NULL)::integer AS "privateReports"
          FROM scoped WHERE "confirmedAt" IS NOT NULL`
        : [];
    return {
      canCreatePrivate: Boolean(referee),
      items: page.map((row) => ({
        id: row.id,
        context: contextOf(row),
        lifecycle: row.lifecycle,
        title: row.title,
        home: side(row.homeTeamId, row.homeName, row.homeBadgeUrl),
        away: side(row.awayTeamId, row.awayName, row.awayBadgeUrl),
        scheduledAt: row.scheduledAt?.toISOString() ?? null,
        venueLabel: row.venueLabel,
        confirmedAt: row.confirmedAt?.toISOString() ?? null,
      })),
      nextCursor:
        last && rows.length > query.limit
          ? Buffer.from(
              JSON.stringify({
                priority: last.priority,
                scheduledAt: last.scheduledAt?.toISOString() ?? null,
                id: last.id,
              }),
            ).toString("base64url")
          : null,
      record: record ?? null,
    };
  }
}

function decodeCursor(value: string): unknown {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
