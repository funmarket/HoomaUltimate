import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  RefereeHireCreate,
  RefereeHireDecision,
  RefereeHireRequest,
  RefereeFixtureContext,
} from "@hooma/contracts/officiating";
import { OfficiatingError } from "../domain/officiating-error.js";

const publicName = { select: { presentation: { select: { username: true, displayName: true } } } };
const requestSelect = {
  id: true,
  refereeId: true,
  requesterId: true,
  status: true,
  note: true,
  fixtureId: true,
  createdAt: true,
  requester: publicName,
  referee: publicName,
} satisfies Prisma.OfficiatingHireRequestSelect;
type HireRow = Prisma.OfficiatingHireRequestGetPayload<{ select: typeof requestSelect }>;

function present(row: HireRow, actor: string): RefereeHireRequest {
  const received = row.refereeId === actor;
  const other = (received ? row.requester : row.referee).presentation;
  if (!other) throw new OfficiatingError("OFFICIATING_FIXTURE_NOT_FOUND", "Request unavailable");
  return {
    id: row.id,
    status: row.status,
    direction: received ? "RECEIVED" : "SENT",
    other,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    canCreateFixture: received && row.status === "ACCEPTED" && !row.fixtureId,
    matchCreated: row.fixtureId !== null,
    // Organizer consent never grants access to the referee's private Board.
    fixtureId: received ? row.fixtureId : null,
  };
}

export class PrismaRefereeHire {
  constructor(private readonly db: PrismaClient) {}

  async list(actor: string) {
    const items = await this.db.officiatingHireRequest.findMany({
      where: { OR: [{ requesterId: actor }, { refereeId: actor }] },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 50,
      select: requestSelect,
    });
    return {
      items: items
        .filter((row) => (row.refereeId === actor ? row.requester : row.referee).presentation)
        .map((row) => present(row, actor)),
    };
  }

  /** Handoff only: the selected fixture owner still controls all real appointment writes. */
  async eligibleFixtures(actor: string, competitionOfficiating: boolean) {
    const coachingTeam = {
      status: "ACTIVE",
      responsibilities: { some: { userId: actor, role: "COACH", revokedAt: null } },
    } satisfies Prisma.TeamWhereInput;
    const [play, cup, team] = await Promise.all([
      this.db.event.findMany({
        where: {
          type: "PLAY",
          status: "PUBLISHED",
          OR: [
            { createdByUserId: actor },
            {
              community: {
                status: "ACTIVE",
                memberships: {
                  some: { userId: actor, leftAt: null, role: { in: ["FOUNDER", "COACH"] } },
                },
              },
            },
          ],
          AND: [{ OR: [{ officiatingMatch: null }, { officiatingMatch: { kickedOffAt: null } }] }],
        },
        select: { id: true, title: true, startsAt: true },
        orderBy: [{ startsAt: "desc" }, { id: "desc" }],
        take: 20,
      }),
      competitionOfficiating
        ? this.db.tournamentMatch.findMany({
            where: {
              tournament: { organizerUserId: actor, status: "IN_PROGRESS" },
              completedAt: null,
              homeEntryId: { not: null },
              awayEntryId: { not: null },
              OR: [{ officiating: null }, { officiating: { kickedOffAt: null } }],
            },
            select: {
              id: true,
              tournamentId: true,
              scheduledAt: true,
              tournament: { select: { name: true } },
              home: { select: { team: { select: { name: true } } } },
              away: { select: { team: { select: { name: true } } } },
            },
            orderBy: [{ scheduledAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
            take: 20,
          })
        : [],
      competitionOfficiating
        ? this.db.teamGame.findMany({
            where: {
              challengeId: { not: null },
              kind: "CHALLENGE",
              status: "CONFIRMED",
              AND: [
                { OR: [{ officiatingMatch: null }, { officiatingMatch: { kickedOffAt: null } }] },
                {
                  OR: [
                    { homeTeam: coachingTeam, awayTeam: { isNot: coachingTeam } },
                    { awayTeam: coachingTeam, homeTeam: { isNot: coachingTeam } },
                  ],
                },
              ],
            },
            select: {
              id: true,
              scheduledAt: true,
              homeTeam: { select: { name: true } },
              awayTeam: { select: { name: true } },
            },
            orderBy: [{ scheduledAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
            take: 20,
          })
        : [],
    ]);
    const items: { title: string; scheduledAt: string | null; context: RefereeFixtureContext }[] = [
      ...play.map((event) => ({
        title: event.title,
        scheduledAt: event.startsAt.toISOString(),
        context: { type: "PLAY" as const, eventId: event.id },
      })),
      ...cup.map((match) => ({
        title: `${match.tournament.name} · ${match.home!.team.name} vs ${match.away!.team.name}`,
        scheduledAt: match.scheduledAt?.toISOString() ?? null,
        context: {
          type: "TOURNAMENT" as const,
          tournamentId: match.tournamentId,
          matchId: match.id,
        },
      })),
      ...team.map((game) => ({
        title: `${game.homeTeam.name} vs ${game.awayTeam.name}`,
        scheduledAt: game.scheduledAt?.toISOString() ?? null,
        context: { type: "TEAM_GAME" as const, gameId: game.id },
      })),
    ];
    return { items };
  }

  async request(actor: string, input: RefereeHireCreate) {
    return this.db.$transaction(async (tx) => {
      const note = input.note ?? null;
      // Profile edits update presentation before User. Hold the consent row while resolving it and writing.
      const [target] = await tx.$queryRaw<{ userId: string }[]>`
        SELECT "userId" FROM "UserPresentation"
        WHERE username = ${input.username} AND "refereeDirectoryOptIn" = TRUE FOR SHARE`;
      if (!target) throw unavailable();
      if (target.userId === actor)
        throw new OfficiatingError("OFFICIATING_FORBIDDEN", "You cannot hire yourself");
      const referee = await tx.user.findFirst({
        where: {
          id: target.userId,
          identities: { has: "REFEREE" },
          sanctionsReceived: {
            none: {
              actionType: "ACCOUNT_DISABLED",
              clearedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
          },
        },
        select: { id: true },
      });
      if (!referee) throw unavailable();

      await tx.officiatingHireRequest.createMany({
        data: { requesterId: actor, refereeId: referee.id, commandKey: input.commandKey, note },
        skipDuplicates: true,
      });
      const replay = await tx.officiatingHireRequest.findUnique({
        where: { requesterId_commandKey: { requesterId: actor, commandKey: input.commandKey } },
        select: requestSelect,
      });
      if (replay) {
        if (replay.refereeId !== referee.id || replay.note !== note)
          throw new OfficiatingError(
            "OFFICIATING_COMMAND_CONFLICT",
            "This request key was already used for different details",
          );
        return present(replay, actor);
      }
      throw new OfficiatingError(
        "OFFICIATING_ASSIGNMENT_CONFLICT",
        "You already have an open request with this referee. Open it on your Desk.",
      );
    });
  }

  async decide(actor: string, id: string, { decision }: RefereeHireDecision) {
    return this.db.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "OfficiatingHireRequest"
        WHERE id = ${id} AND ("refereeId" = ${actor} OR "requesterId" = ${actor}) FOR UPDATE`;
      if (!locked)
        throw new OfficiatingError("OFFICIATING_FIXTURE_NOT_FOUND", "Request unavailable");
      const row = await tx.officiatingHireRequest.findUniqueOrThrow({
        where: { id },
        select: requestSelect,
      });
      if ((decision === "WITHDRAW" ? row.requesterId : row.refereeId) !== actor)
        throw new OfficiatingError("OFFICIATING_FORBIDDEN", "You cannot make that decision");
      const status = { ACCEPT: "ACCEPTED", DECLINE: "DECLINED", WITHDRAW: "WITHDRAWN" }[
        decision
      ] as "ACCEPTED" | "DECLINED" | "WITHDRAWN";
      if (row.status === status) return present(row, actor);
      if (row.status !== "PENDING")
        throw new OfficiatingError(
          "OFFICIATING_ASSIGNMENT_CONFLICT",
          "This request is no longer pending. Refresh to check the outcome.",
        );
      if (status === "ACCEPTED") {
        const eligible = await tx.user.findFirst({
          where: { id: actor, identities: { has: "REFEREE" }, presentation: { isNot: null } },
          select: { id: true },
        });
        if (!eligible) throw unavailable();
      }
      const changed = await tx.officiatingHireRequest.update({
        where: { id },
        data: { status },
        select: requestSelect,
      });
      return present(changed, actor);
    });
  }
}

function unavailable() {
  return new OfficiatingError(
    "OFFICIATING_ASSIGNMENT_CONFLICT",
    "This referee is no longer available for Hire. Choose a listed referee.",
  );
}

/** Explicit fixture creation and consumption share the same locked request transaction. */
export async function lockAcceptedHire(
  tx: Prisma.TransactionClient,
  requestId: string,
  refereeId: string,
) {
  const [request] = await tx.$queryRaw<{ status: HireRow["status"]; fixtureId: string | null }[]>`
    SELECT status, "fixtureId" FROM "OfficiatingHireRequest"
    WHERE id = ${requestId} AND "refereeId" = ${refereeId} FOR UPDATE`;
  if (!request)
    throw new OfficiatingError(
      "OFFICIATING_FORBIDDEN",
      "Only the requested referee can create this match",
    );
  if (request.status !== "ACCEPTED")
    throw new OfficiatingError(
      "OFFICIATING_ASSIGNMENT_CONFLICT",
      "Accept the request before creating its match",
    );
  return request.fixtureId;
}
