import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@hooma/database";
import type { PrivateRefereeFixtureCreate } from "@hooma/contracts/officiating";
import type { RefereeFixturePort } from "../application/referee-board.store.js";
import { OfficiatingError } from "../domain/officiating-error.js";
import { numberPrivateParticipants } from "../domain/private-participants.js";

/** Private fixture identity, consent and participant labels belong to Officiating. */
export class PrismaPrivateRefereeFixture implements RefereeFixturePort {
  constructor(
    private readonly db: PrismaClient,
    private readonly now = () => new Date(),
  ) {}

  async create(ownerUserId: string, input: PrivateRefereeFixtureCreate) {
    if (input.consentAttested !== true)
      throw new OfficiatingError(
        "OFFICIATING_NOT_READY",
        "Participant or guardian consent is required",
      );
    const participants = [
      ...numberPrivateParticipants(input.home).map((player) => ({
        ...player,
        side: "HOME" as const,
      })),
      ...numberPrivateParticipants(input.away).map((player) => ({
        ...player,
        side: "AWAY" as const,
      })),
    ];
    if (
      !["HOME", "AWAY"].every((side) =>
        participants.some((player) => player.side === side && player.role === "STARTER"),
      )
    )
      throw new OfficiatingError("OFFICIATING_NOT_READY", "Each side needs a starter");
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
      const now = this.now();
      const fixture = await tx.officiatingPrivateFixture.create({
        data: {
          ownerUserId,
          homeName: input.homeName,
          awayName: input.awayName,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          consentedAt: now,
          participants: {
            create: participants.map((player) => ({
              ...player,
              id: `external-${randomUUID()}`,
            })),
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
        select: { id: true },
      });
      return fixture;
    });
  }

  async load(viewerUserId: string, ownerContextId: string, fixtureId: string) {
    if (ownerContextId !== fixtureId) return null;
    const fixture = await this.db.officiatingPrivateFixture.findFirst({
      where: { id: fixtureId, ownerUserId: viewerUserId },
      select: {
        id: true,
        homeName: true,
        awayName: true,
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
      homeBadgeUrl: null,
      awayBadgeUrl: null,
      scheduledAt: fixture.scheduledAt,
      venueLabel: null,
      completed: fixture.completedAt !== null,
    };
  }

  /** Read-only share lookup; the write-side load above remains owner-only. */
  async loadShared(viewerUserId: string | null, fixtureId: string) {
    const fixture = await this.db.officiatingPrivateFixture.findUnique({
      where: { id: fixtureId },
      select: {
        id: true,
        ownerUserId: true,
        homeName: true,
        awayName: true,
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
      homeEntryId: "HOME",
      awayEntryId: "AWAY",
      homeName: fixture.homeName,
      awayName: fixture.awayName,
      homeTeamId: null,
      awayTeamId: null,
      homeBadgeUrl: null,
      awayBadgeUrl: null,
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
      const [fixture] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "OfficiatingPrivateFixture" WHERE id = ${fixtureId} AND "ownerUserId" = ${ownerUserId} FOR UPDATE`;
      if (!fixture)
        throw new OfficiatingError("OFFICIATING_FIXTURE_NOT_FOUND", "Fixture not found");
      const saved = await tx.officiatingPrivateParticipant.updateMany({
        where: { id: participantId, fixtureId },
        data: { nickname: null },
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
