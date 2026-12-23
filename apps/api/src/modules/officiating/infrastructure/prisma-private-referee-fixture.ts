import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  PrivateRefereeFixtureCreate,
  PrivateRefereeParticipantAdd,
} from "@hooma/contracts/officiating";
import type { RefereeFixturePort } from "../application/referee-board.store.js";
import { OfficiatingError } from "../domain/officiating-error.js";
import { numberPrivateParticipants } from "../domain/private-participants.js";
import { lockAcceptedHire } from "./prisma-referee-hire.js";

type PrivateTeamIdentity = { id: string; name: string; badgeUrl: string | null };

/** Private fixture identity, consent and participant labels belong to Officiating. */
export class PrismaPrivateRefereeFixture implements RefereeFixturePort {
  constructor(
    private readonly db: PrismaClient,
    private readonly now = () => new Date(),
    private readonly publicTeams: (
      tx: Prisma.TransactionClient,
      teamIds: readonly string[],
    ) => Promise<readonly PrivateTeamIdentity[]> = async () => [],
  ) {}

  async create(ownerUserId: string, input: PrivateRefereeFixtureCreate) {
    if (input.consentAttested !== true)
      throw new OfficiatingError(
        "OFFICIATING_NOT_READY",
        "Participant or guardian consent is required",
      );
    const teamOnly = input.rosterMode === "TEAM_ONLY";
    if (teamOnly && (input.home.length || input.away.length))
      throw new OfficiatingError(
        "OFFICIATING_PARTICIPANT_INVALID",
        "Team-only matches cannot include players",
      );
    if (
      !teamOnly &&
      [...input.home, ...input.away].some(
        (player) => !player.nickname?.trim() && !player.registeredUsername,
      )
    )
      throw new OfficiatingError(
        "OFFICIATING_PARTICIPANT_INVALID",
        "Enter a nickname or HOOMA username for every player",
      );
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${ownerUserId} FOR UPDATE`;
      const owner = await tx.user.findUnique({
        where: { id: ownerUserId },
        select: {
          identities: true,
          presentation: { select: { userId: true } },
        },
      });
      if (!owner?.identities.includes("REFEREE") || !owner.presentation)
        throw new OfficiatingError(
          "OFFICIATING_FORBIDDEN",
          "A registered HOOMA referee is required",
        );
      if (input.hireRequestId) {
        const saved = await lockAcceptedHire(tx, input.hireRequestId, ownerUserId);
        if (saved)
          return tx.officiatingPrivateFixture.findUniqueOrThrow({
            where: { id: saved },
            select: { id: true, shareToken: true },
          });
      }
      const [homeSide, awaySide] = await this.resolveSides(tx, input);
      const now = this.now();
      const accounts = await this.registeredUsers(
        tx,
        [...input.home, ...input.away].map((player) => player.registeredUsername),
        now,
      );
      const registered = new Set<string>();
      const participants: Prisma.OfficiatingPrivateParticipantUncheckedCreateWithoutFixtureInput[] =
        [];
      for (const [side, players] of [
        ["HOME", input.home],
        ["AWAY", input.away],
      ] as const) {
        const numbered = numberPrivateParticipants(players);
        for (const [index, player] of numbered.entries()) {
          const registeredUserId = resolvedParticipant(
            accounts,
            players[index]?.registeredUsername,
          );
          if (registeredUserId && registered.has(registeredUserId)) throw duplicatePlayer();
          if (registeredUserId) registered.add(registeredUserId);
          participants.push({ ...player, side, registeredUserId, id: `external-${randomUUID()}` });
        }
      }
      if (
        !teamOnly &&
        !["HOME", "AWAY"].every((side) =>
          participants.some((player) => player.side === side && player.role === "STARTER"),
        )
      )
        throw new OfficiatingError("OFFICIATING_NOT_READY", "Each side needs a starter");
      const fixture = await tx.officiatingPrivateFixture.create({
        data: {
          ownerUserId,
          homeName: homeSide.name,
          awayName: awaySide.name,
          homeBadgeUrl: homeSide.badgeUrl,
          awayBadgeUrl: awaySide.badgeUrl,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          consentedAt: now,
          participants: {
            create: participants,
          },
          board: {
            create: {
              enabled: true,
              assignments: {
                create: {
                  officialUserId: ownerUserId,
                  appointedByUserId: ownerUserId,
                  status: "ACTIVE",
                  respondedAt: now,
                },
              },
            },
          },
        },
        select: { id: true, shareToken: true },
      });
      if (input.hireRequestId)
        await tx.officiatingHireRequest.update({
          where: { id: input.hireRequestId },
          data: { fixtureId: fixture.id },
        });
      return fixture;
    });
  }

  private async resolveSides(tx: Prisma.TransactionClient, input: PrivateRefereeFixtureCreate) {
    const { homeTeamId, awayTeamId } = input;
    const ids = [homeTeamId, awayTeamId].filter((id): id is string => id !== undefined);
    const teams = ids.length ? await this.publicTeams(tx, ids) : [];
    const resolve = (side: "Home" | "Away") => {
      const [teamId, name] =
        side === "Home" ? [homeTeamId, input.homeName] : [awayTeamId, input.awayName];
      if (teamId && !name) {
        const team = teams.find((candidate) => candidate.id === teamId);
        if (team) return { name: team.name, badgeUrl: team.badgeUrl };
        throw new OfficiatingError(
          "OFFICIATING_NOT_READY",
          `${side}: this Team is no longer available. Pick another HOOMA Team or enter an external team name.`,
        );
      }
      if (!teamId && name) return { name, badgeUrl: null };
      throw new OfficiatingError(
        "OFFICIATING_NOT_READY",
        `${side}: select one HOOMA Team or enter an external team name.`,
      );
    };
    return [resolve("Home"), resolve("Away")] as const;
  }

  private async registeredUsers(
    tx: Prisma.TransactionClient,
    usernames: (string | undefined)[],
    now: Date,
  ) {
    const names = [...new Set(usernames.flatMap((name) => (name ? [name.toLowerCase()] : [])))];
    if (!names.length) return new Map<string, string>();
    const accounts = await tx.userPresentation.findMany({
      where: {
        username: { in: names },
        user: {
          sanctionsReceived: {
            none: {
              actionType: "ACCOUNT_DISABLED",
              clearedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            },
          },
        },
      },
      select: { username: true, userId: true },
    });
    return new Map(accounts.map((account) => [account.username, account.userId]));
  }

  async addParticipant(
    ownerUserId: string,
    fixtureId: string,
    input: PrivateRefereeParticipantAdd,
  ) {
    if (input.consentAttested !== true)
      throw new OfficiatingError(
        "OFFICIATING_NOT_READY",
        "Participant or guardian consent is required",
      );
    return this.db.$transaction(async (tx) => {
      await this.lockOwnedFixture(tx, ownerUserId, fixtureId);
      const board = await tx.officiatingMatch.findUniqueOrThrow({
        where: { privateFixtureId: fixtureId },
        select: {
          id: true,
          kickedOffAt: true,
          revision: true,
          assignments: {
            where: { status: "ACTIVE", officialUserId: ownerUserId },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!board.assignments.length)
        throw new OfficiatingError(
          "OFFICIATING_FORBIDDEN",
          "Only the assigned referee may add players",
        );
      if (board.kickedOffAt)
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "The participant list is frozen at kickoff",
        );
      if (board.revision !== input.expectedRevision)
        throw new OfficiatingError(
          "OFFICIATING_REVISION_CONFLICT",
          "The fixture changed. Reload before adding a player",
        );
      const existing = await tx.officiatingPrivateParticipant.findMany({
        where: { fixtureId },
        select: { number: true, role: true, side: true, registeredUserId: true },
      });
      // This is the team-only mode's canonical shape. Redaction never deletes participant rows.
      if (existing.length === 0)
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "A team-only match cannot add players",
        );
      if (!input.nickname?.trim() && !input.registeredUsername)
        throw new OfficiatingError(
          "OFFICIATING_PARTICIPANT_INVALID",
          "Enter a nickname or HOOMA username for this player",
        );
      const side = existing.filter((player) => player.side === input.side);
      if (side.length >= 50)
        throw new OfficiatingError(
          "OFFICIATING_PARTICIPANT_INVALID",
          "This side already has 50 players",
        );
      const player = numberPrivateParticipants([...side, input]).at(-1)!;
      const accounts = await this.registeredUsers(tx, [input.registeredUsername], this.now());
      const registeredUserId = resolvedParticipant(accounts, input.registeredUsername);
      if (registeredUserId && existing.some((row) => row.registeredUserId === registeredUserId))
        throw duplicatePlayer();
      const created = await tx.officiatingPrivateParticipant.create({
        data: {
          ...player,
          id: `external-${randomUUID()}`,
          fixtureId,
          side: input.side,
          registeredUserId,
        },
        select: { id: true },
      });
      await tx.officiatingMatch.update({
        where: { id: board.id },
        data: { revision: { increment: 1 } },
      });
      return created;
    });
  }

  private async lockOwnedFixture(
    tx: Prisma.TransactionClient,
    ownerUserId: string,
    fixtureId: string,
  ) {
    const [fixture] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "OfficiatingPrivateFixture" WHERE id = ${fixtureId} AND "ownerUserId" = ${ownerUserId} FOR UPDATE`;
    if (!fixture) throw new OfficiatingError("OFFICIATING_FIXTURE_NOT_FOUND", "Fixture not found");
  }

  async load(viewerUserId: string | null, ownerContextId: string, fixtureId: string) {
    if (viewerUserId === null || ownerContextId !== fixtureId) return null;
    const fixture = await this.db.officiatingPrivateFixture.findFirst({
      where: { id: fixtureId, ownerUserId: viewerUserId },
      select: {
        id: true,
        homeName: true,
        awayName: true,
        homeBadgeUrl: true,
        awayBadgeUrl: true,
        scheduledAt: true,
        completedAt: true,
        consentedAt: true,
      },
    });
    if (!fixture) return null;
    return {
      tournamentId: null,
      tournamentMatchId: null,
      tournamentStatus: null,
      privateFixtureId: fixture.id,
      privateConsentAttested: Boolean(fixture.consentedAt),
      isOrganizer: false,
      homeEntryId: "HOME",
      awayEntryId: "AWAY",
      homeName: fixture.homeName,
      awayName: fixture.awayName,
      homeTeamId: null,
      awayTeamId: null,
      homeBadgeUrl: fixture.homeBadgeUrl,
      awayBadgeUrl: fixture.awayBadgeUrl,
      scheduledAt: fixture.scheduledAt,
      venueLabel: null,
      completed: fixture.completedAt !== null,
    };
  }

  /** Read-only share lookup; the write-side load above remains owner-only. */
  async loadShared(viewerUserId: string | null, shareKey: string) {
    const fixture = await this.db.officiatingPrivateFixture.findFirst({
      where: {
        OR: [
          { shareToken: shareKey },
          ...(viewerUserId ? [{ id: shareKey, ownerUserId: viewerUserId }] : []),
        ],
      },
      select: {
        id: true,
        ownerUserId: true,
        shareToken: true,
        homeName: true,
        awayName: true,
        homeBadgeUrl: true,
        awayBadgeUrl: true,
        scheduledAt: true,
        completedAt: true,
        consentedAt: true,
        participants: {
          where: { nickname: null },
          orderBy: [{ side: "asc" }, { number: "asc" }],
          select: { number: true },
        },
      },
    });
    if (!fixture) return null;
    return {
      tournamentId: null,
      tournamentMatchId: null,
      tournamentStatus: null,
      privateFixtureId: fixture.id,
      privateConsentAttested: Boolean(fixture.consentedAt),
      isOrganizer: viewerUserId === fixture.ownerUserId,
      ...(viewerUserId === fixture.ownerUserId && { privateShareToken: fixture.shareToken }),
      homeEntryId: "HOME",
      awayEntryId: "AWAY",
      homeName: fixture.homeName,
      awayName: fixture.awayName,
      homeTeamId: null,
      awayTeamId: null,
      homeBadgeUrl: fixture.homeBadgeUrl,
      awayBadgeUrl: fixture.awayBadgeUrl,
      scheduledAt: fixture.scheduledAt,
      venueLabel: null,
      completed: fixture.completedAt !== null,
      redactedParticipantLabels: [
        ...new Set(fixture.participants.map((player) => `#${player.number}`)),
      ],
    };
  }

  /** Redact only the mutable display label; the identifier, shirt number, timeline and report never change. */
  async anonymize(ownerUserId: string, fixtureId: string, participantId: string) {
    return this.db.$transaction(async (tx) => {
      await this.lockOwnedFixture(tx, ownerUserId, fixtureId);
      const saved = await tx.officiatingPrivateParticipant.updateMany({
        where: { id: participantId, fixtureId },
        data: { nickname: null, registeredUserId: null },
      });
      if (!saved.count)
        throw new OfficiatingError(
          "OFFICIATING_PARTICIPANT_INVALID",
          "Participant not found in this fixture",
        );
      return { anonymized: true };
    });
  }
}

function duplicatePlayer() {
  return new OfficiatingError(
    "OFFICIATING_COMMAND_CONFLICT",
    "This HOOMA player is already on the fixture roster",
  );
}

function resolvedParticipant(accounts: Map<string, string>, username: string | undefined) {
  if (!username) return null;
  const account = accounts.get(username.toLowerCase());
  if (!account)
    throw new OfficiatingError(
      "OFFICIATING_PARTICIPANT_INVALID",
      "Choose an active HOOMA username",
    );
  return account;
}
