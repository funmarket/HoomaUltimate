import type { CountryCode } from "@hooma/contracts/countries";
import { fixtureSeasonBounds, type FixtureFilters } from "@hooma/contracts/team-games";
import { parseStreamLink } from "@hooma/contracts/arena-live";
import type { PublicTeamFixture } from "@hooma/contracts/team-games";
import { teamCapabilityTeamFilters } from "@hooma/database";
import { enqueueTeamActivityNotice } from "./team-activity-notification-outbox.js";
import { publicTeamWhere } from "./public-team-visibility.js";
import { teamIdentityVersion } from "../domain/team-identity-version.js";
import type { Prisma, PrismaClient } from "@hooma/database";
import { TEAM_IDENTITY_MEDIA_RECONCILE_TOPIC } from "@hooma/contracts/teams";
import type {
  TeamCapabilityInput,
  TeamChallengeCreateInput,
  TeamCreateInput,
  TeamLineupInput,
  TeamUpdateInput,
} from "@hooma/contracts";
import type {
  OrganizerTeamPerson,
  TeamAccessRecord,
  TeamListInput,
  TeamRepository,
} from "../application/team.repository.js";

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 70) || "team"
  );
}

function teamCreateData(
  userId: string,
  input: TeamCreateInput,
  slug: string,
): Prisma.TeamUncheckedCreateInput {
  return {
    communityId: input.communityId ?? null,
    name: input.name,
    slug,
    createdByUserId: userId,
    ...(input.motto !== undefined ? { motto: input.motto } : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.country !== undefined ? { country: input.country } : {}),
    ...(input.houma !== undefined ? { houma: input.houma } : {}),
    ...(input.badgeUrl !== undefined
      ? {
          badgeUrl: input.badgeUrl,
          badgeMediaId: null,
          badgeObjectKey: null,
          badgeContentType: null,
          badgeSizeBytes: null,
        }
      : {}),
    ...(input.bannerUrl !== undefined
      ? {
          bannerUrl: input.bannerUrl,
          bannerMediaId: null,
          bannerObjectKey: null,
          bannerContentType: null,
          bannerSizeBytes: null,
        }
      : {}),
  };
}

function teamUpdateData(input: TeamUpdateInput): Prisma.TeamUncheckedUpdateInput {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.motto !== undefined ? { motto: input.motto } : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.country !== undefined ? { country: input.country } : {}),
    ...(input.houma !== undefined ? { houma: input.houma } : {}),
    ...(input.badgeUrl !== undefined
      ? {
          badgeUrl: input.badgeUrl,
          badgeMediaId: null,
          badgeObjectKey: null,
          badgeContentType: null,
          badgeSizeBytes: null,
        }
      : {}),
    ...(input.bannerUrl !== undefined
      ? {
          bannerUrl: input.bannerUrl,
          bannerMediaId: null,
          bannerObjectKey: null,
          bannerContentType: null,
          bannerSizeBytes: null,
        }
      : {}),
  };
}

function lineupSlots(input: TeamLineupInput) {
  return input.slots.map((slot) => ({
    teamPlayerId: slot.teamPlayerId ?? null,
    position: slot.position,
    x: slot.x,
    y: slot.y,
    isStarter: slot.isStarter,
    sortOrder: slot.sortOrder,
  }));
}

const fixtureSelect = {
  id: true,
  challengerTeamId: true,
  challengedTeamId: true,
  format: true,
  proposedAt: true,
  status: true,
  placeId: true,
  venueCity: true,
  venueCountryCode: true,
  place: { select: { city: true, countryCode: true } },
  game: {
    select: {
      id: true,
      format: true,
      status: true,
      scheduledAt: true,
      placeId: true,
      venueCity: true,
      venueCountryCode: true,
      place: { select: { city: true, countryCode: true } },
      broadcastLink: true,
      officiatingMatch: { select: { phase: true } },
      officialResults: {
        orderBy: { revision: "desc" },
        take: 1,
        select: { homeScore: true, awayScore: true },
      },
    },
  },
} satisfies Prisma.TeamChallengeSelect;

type FixtureRow = Prisma.TeamChallengeGetPayload<{ select: typeof fixtureSelect }>;

const lineupSelect = {
  id: true,
  name: true,
  formation: true,
  matchFormat: true,
  published: true,
  isCurrent: true,
  updatedAt: true,
  slots: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      id: true,
      teamPlayerId: true,
      position: true,
      x: true,
      y: true,
      isStarter: true,
      sortOrder: true,
    },
  },
} satisfies Prisma.TeamLineupSelect;

const teamDetailSelect = {
  id: true,
  communityId: true,
  slug: true,
  name: true,
  motto: true,
  city: true,
  country: true,
  houma: true,
  badgeUrl: true,
  badgeMediaId: true,
  bannerUrl: true,
  bannerMediaId: true,
  community: { select: { id: true, name: true, slug: true } },
  players: {
    where: { leftAt: null, active: true },
    select: {
      id: true,
      userId: true,
      joinedAt: true,
      user: { select: { presentation: true } },
    },
    orderBy: { joinedAt: "asc" },
  },
  responsibilities: {
    where: { revokedAt: null },
    select: { userId: true, role: true, user: { select: { presentation: true } } },
  },
  lineups: {
    where: { published: true, active: true },
    orderBy: { updatedAt: "desc" },
    take: 1,
    select: lineupSelect,
  },
} satisfies Prisma.TeamSelect;

const teamSummarySelect = {
  id: true,
  slug: true,
  name: true,
  motto: true,
  city: true,
  country: true,
  houma: true,
  badgeUrl: true,
  badgeMediaId: true,
  bannerUrl: true,
  bannerMediaId: true,
  communityId: true,
  _count: { select: { players: { where: { leftAt: null, active: true } } } },
  // Photos only, no names: the first active players, in the order they joined.
  players: {
    where: { leftAt: null, active: true },
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    take: 5,
    select: { user: { select: { presentation: { select: { photoUrl: true } } } } },
  },
} satisfies Prisma.TeamSelect;

/** Replaces the previewed players with the photo-only `memberPreview` the cards show. */
function withMemberPreview<
  T extends { players: { user: { presentation: { photoUrl: string | null } | null } }[] },
>(row: T) {
  const { players, ...rest } = row;
  return {
    ...rest,
    memberPreview: players.map((p) => ({ photoUrl: p.user.presentation?.photoUrl ?? null })),
  };
}

/** Privacy-safe Team identity for Challenge/Game reads: no media keys, ids or persistence fields. */
const challengeTeamSelect = {
  id: true,
  slug: true,
  name: true,
  city: true,
  houma: true,
} satisfies Prisma.TeamSelect;

/** List reads add only the crest, so Challenge and Game cards can show both Teams. */
const challengeTeamCardSelect = {
  ...challengeTeamSelect,
  badgeUrl: true,
  badgeMediaId: true,
} satisfies Prisma.TeamSelect;

/**
 * Game cards add the Team's Coach and public Community name. The Coach is the earliest active
 * COACH responsibility; only the display name and photo the Coach already shows publicly are read.
 */
const gameTeamCardSelect = {
  ...challengeTeamCardSelect,
  community: { select: { name: true, visibility: true } },
  responsibilities: {
    where: { role: "COACH", revokedAt: null },
    orderBy: { createdAt: "asc" },
    take: 1,
    select: {
      user: { select: { presentation: { select: { displayName: true, photoUrl: true } } } },
    },
  },
} satisfies Prisma.TeamSelect;

const gameChallengeSelect = {
  id: true,
  status: true,
  format: true,
  message: true,
} satisfies Prisma.TeamChallengeSelect;

const gamePlaceSelect = {
  countryCode: true,
  id: true,
  name: true,
  address: true,
  city: true,
  houma: true,
} satisfies Prisma.PlaceSelect;

type CrestTeam = { id: string; badgeUrl: string | null; badgeMediaId: string | null };

// Members read their own Team image through the authenticated route, so a private-Community
// Team's image resolves with one request; public reads keep the public route.
function teamIdentityBase(teamId: string, audience: "public" | "member") {
  return audience === "member"
    ? `/api/v1/teams/${encodeURIComponent(teamId)}`
    : `/api/public/v1/teams/${encodeURIComponent(teamId)}`;
}

function withTeamIdentityUrls<
  T extends {
    id: string;
    badgeUrl: string | null;
    badgeMediaId: string | null;
    bannerUrl: string | null;
    bannerMediaId: string | null;
  },
>(row: T, audience: "public" | "member" = "public") {
  const { badgeMediaId, bannerMediaId, ...publicRow } = row;
  const base = teamIdentityBase(row.id, audience);
  return {
    ...publicRow,
    badgeUrl: badgeMediaId ? `${base}/identity/badge/content` : row.badgeUrl,
    bannerUrl: bannerMediaId ? `${base}/identity/banner/content` : row.bannerUrl,
  };
}
/** Resolves each listed Team's crest to its public image route and never exposes media ids. */
function withCardCrests<K extends string, R extends Record<K, CrestTeam>>(
  row: R,
  keys: readonly K[],
): R {
  const resolved = { ...row };
  for (const key of keys) {
    const { badgeMediaId, ...team } = row[key];
    resolved[key] = {
      ...team,
      badgeUrl: badgeMediaId
        ? `${teamIdentityBase(team.id, "public")}/identity/badge/content`
        : team.badgeUrl,
    } as R[K];
  }
  return resolved;
}

/** A narrow Team read for owning transactions that only need public presentation. */
export async function readPublicTeamIdentities(
  db: Pick<PrismaClient, "team">,
  teamIds: readonly string[],
  options?: { pinBadgeVersion?: boolean },
) {
  if (teamIds.length === 0) return [];
  const rows = await db.team.findMany({
    where: { id: { in: [...teamIds] }, ...publicTeamWhere() },
    select: {
      id: true,
      name: true,
      badgeUrl: true,
      badgeMediaId: true,
      bannerUrl: true,
      bannerMediaId: true,
    },
  });
  return rows.map((row) => {
    const { id, name, badgeUrl } = withTeamIdentityUrls(row);
    return {
      id,
      name,
      badgeUrl:
        options?.pinBadgeVersion && badgeUrl && row.badgeMediaId
          ? `${badgeUrl}?snapshot=${teamIdentityVersion(row.badgeMediaId)}`
          : badgeUrl,
    };
  });
}

export class PrismaTeamRepository implements TeamRepository {
  constructor(private readonly db: PrismaClient) {}

  async listPublic(input: TeamListInput) {
    const search = input.search?.trim();
    const rows = await this.db.team.findMany({
      where: {
        AND: [publicTeamWhere()],
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { city: { contains: search, mode: "insensitive" } },
                { houma: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
        ...(input.city ? { city: { contains: input.city.trim(), mode: "insensitive" } } : {}),
        ...(input.houma ? { houma: { contains: input.houma.trim(), mode: "insensitive" } } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: teamSummarySelect,
    });
    return {
      items: rows.slice(0, input.limit).map((row) => withTeamIdentityUrls(withMemberPreview(row))),
      nextCursor: rows.length > input.limit ? (rows[input.limit - 1]?.id ?? null) : null,
    };
  }

  async getPublic(teamId: string) {
    const row = await this.db.team.findFirst({
      where: { id: teamId, ...publicTeamWhere() },
      select: teamDetailSelect,
    });
    return row ? withTeamIdentityUrls(row) : null;
  }

  getPublicIdentities(teamIds: readonly string[]) {
    return readPublicTeamIdentities(this.db, teamIds);
  }

  /** The same Team detail for management pages, without the public Community visibility filter. */
  async getManaged(teamId: string, userId: string, anyTeam: boolean) {
    const row = await this.db.team.findFirst({
      where: {
        id: teamId,
        status: "ACTIVE",
        ...(anyTeam ? {} : { OR: this.managedTeamFilters(userId) }),
      },
      select: teamDetailSelect,
    });
    return row ? withTeamIdentityUrls(row, "member") : null;
  }

  /** Active players and managers (any responsibility holder, Community Founder/Coach) of the Team. */
  async isMember(teamId: string, userId: string, anyTeam: boolean) {
    const row = await this.db.team.findFirst({
      where: {
        id: teamId,
        status: "ACTIVE",
        ...(anyTeam
          ? {}
          : {
              OR: [
                ...this.managedTeamFilters(userId),
                { players: { some: { userId, leftAt: null, active: true } } },
              ],
            }),
      },
      select: { id: true },
    });
    return row !== null;
  }

  async listMine(userId: string) {
    const rows = await this.db.team.findMany({
      where: {
        status: "ACTIVE",
        players: { some: { userId, leftAt: null, active: true } },
      },
      select: teamSummarySelect,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    });
    return rows.map((row) => withTeamIdentityUrls(withMemberPreview(row), "member"));
  }

  async listManaged(userId: string) {
    const rows = await this.db.team.findMany({
      where: { status: "ACTIVE", OR: this.managedTeamFilters(userId) },
      select: {
        id: true,
        slug: true,
        name: true,
        badgeUrl: true,
        badgeMediaId: true,
        bannerUrl: true,
        bannerMediaId: true,
        communityId: true,
        city: true,
        houma: true,
      },
      orderBy: { name: "asc" },
    });
    return rows.map((row) => withTeamIdentityUrls(row, "member"));
  }

  async organizerTeamPeople(userId: string): Promise<OrganizerTeamPerson[]> {
    const presentation = { select: { username: true, displayName: true } };
    // Eligible people only: an account under an active ACCOUNT_DISABLED sanction is never offered.
    const notDisabled: Prisma.UserWhereInput = {
      sanctionsReceived: {
        none: {
          actionType: "ACCOUNT_DISABLED",
          clearedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      },
    };
    const rows = await this.db.team.findMany({
      where: {
        status: "ACTIVE",
        OR: [
          { players: { some: { userId, leftAt: null, active: true } } },
          { responsibilities: { some: { userId, revokedAt: null } } },
        ],
      },
      select: {
        players: {
          where: { leftAt: null, active: true, user: notDisabled },
          select: { userId: true, user: { select: { presentation } } },
        },
        responsibilities: {
          where: { revokedAt: null, user: notDisabled },
          select: { role: true, userId: true, user: { select: { presentation } } },
        },
      },
    });
    const people: OrganizerTeamPerson[] = [];
    for (const row of rows) {
      for (const player of row.players) {
        if (player.user.presentation) {
          people.push({
            userId: player.userId,
            username: player.user.presentation.username,
            displayName: player.user.presentation.displayName,
            role: "PLAYER",
          });
        }
      }
      for (const responsibility of row.responsibilities) {
        if (responsibility.user.presentation) {
          people.push({
            userId: responsibility.userId,
            username: responsibility.user.presentation.username,
            displayName: responsibility.user.presentation.displayName,
            role: responsibility.role,
          });
        }
      }
    }
    return people;
  }

  async isActiveMember(teamId: string, userId: string): Promise<boolean> {
    const count = await this.db.team.count({
      where: {
        id: teamId,
        status: "ACTIVE",
        OR: [
          { players: { some: { userId, active: true } } },
          { responsibilities: { some: { userId, revokedAt: null } } },
        ],
      },
    });
    return count > 0;
  }

  async access(teamId: string, userId: string): Promise<TeamAccessRecord | null> {
    const team = await this.db.team.findUnique({
      where: { id: teamId },
      select: {
        status: true,
        communityId: true,
        responsibilities: { where: { userId, revokedAt: null }, select: { role: true } },
        capabilityGrants: { where: { userId, revokedAt: null }, select: { capability: true } },
        community: {
          select: { memberships: { where: { userId, leftAt: null }, select: { role: true } } },
        },
      },
    });
    if (!team || team.status !== "ACTIVE") return null;
    const responsibility =
      team.responsibilities.find((row) => row.role === "COACH")?.role ??
      team.responsibilities[0]?.role ??
      null;
    return {
      communityId: team.communityId,
      responsibility,
      grants: team.capabilityGrants.map((row) => row.capability),
      communityRole: team.community?.memberships[0]?.role ?? null,
    };
  }

  async create(userId: string, input: TeamCreateInput) {
    const base = slugify(input.name);
    let slug = base;
    let suffix = 1;
    while (await this.db.team.findUnique({ where: { slug }, select: { id: true } })) {
      slug = `${base}-${suffix++}`;
    }
    return this.db.$transaction(async (tx) => {
      const team = await tx.team.create({ data: teamCreateData(userId, input, slug) });
      await tx.teamPlayer.create({ data: { teamId: team.id, userId } });
      await tx.teamResponsibilityAssignment.create({
        data: { teamId: team.id, userId, role: "COACH" },
      });
      return team;
    });
  }

  async update(teamId: string, input: TeamUpdateInput) {
    return this.db.$transaction(async (tx) => {
      const current = await tx.team.findUniqueOrThrow({
        where: { id: teamId },
        select: {
          badgeMediaId: true,
          badgeObjectKey: true,
          bannerMediaId: true,
          bannerObjectKey: true,
        },
      });
      const updated = await tx.team.update({ where: { id: teamId }, data: teamUpdateData(input) });
      const cleanup = [
        input.badgeUrl !== undefined && current.badgeMediaId && current.badgeObjectKey
          ? {
              mediaId: current.badgeMediaId,
              objectKey: current.badgeObjectKey,
              slot: "badge" as const,
            }
          : null,
        input.bannerUrl !== undefined && current.bannerMediaId && current.bannerObjectKey
          ? {
              mediaId: current.bannerMediaId,
              objectKey: current.bannerObjectKey,
              slot: "banner" as const,
            }
          : null,
      ];
      for (const candidate of cleanup)
        if (candidate)
          await tx.outboxEvent.create({
            data: {
              id: candidate.mediaId,
              topic: TEAM_IDENTITY_MEDIA_RECONCILE_TOPIC,
              aggregateType: "TeamIdentityMedia",
              aggregateId: teamId,
              payload: { teamId, ...candidate },
            },
          });
      return updated;
    });
  }

  async addPlayer(teamId: string, targetUserId: string, actorUserId: string) {
    return this.db.$transaction(async (tx) => {
      const before = await tx.teamPlayer.findUnique({
        where: { teamId_userId: { teamId, userId: targetUserId } },
        select: { active: true },
      });
      const player = await tx.teamPlayer.upsert({
        where: { teamId_userId: { teamId, userId: targetUserId } },
        create: { teamId, userId: targetUserId },
        update: { leftAt: null, joinedAt: new Date(), active: true },
      });
      // Re-adding someone who is already an active player changes nothing, so it stays silent.
      if (!before?.active)
        await enqueueTeamActivityNotice(tx, {
          type: "TEAM_PLAYER_ADDED",
          referenceId: teamId,
          actorUserId,
          recipientUserId: targetUserId,
        });
      return player;
    });
  }

  async removePlayer(teamId: string, targetUserId: string, actorUserId: string): Promise<number> {
    return this.db.$transaction(async (tx) => {
      const result = await tx.teamPlayer.updateMany({
        where: { teamId, userId: targetUserId, leftAt: null },
        data: { leftAt: new Date(), active: false },
      });
      if (result.count)
        await enqueueTeamActivityNotice(tx, {
          type: "TEAM_MEMBERSHIP_REMOVED",
          referenceId: teamId,
          actorUserId,
          recipientUserId: targetUserId,
        });
      return result.count;
    });
  }

  async assignAssistant(
    teamId: string,
    targetUserId: string,
    capabilities: readonly TeamCapabilityInput[],
    coachUserId: string,
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.teamPlayer.upsert({
        where: { teamId_userId: { teamId, userId: targetUserId } },
        create: { teamId, userId: targetUserId },
        update: { leftAt: null, active: true },
      });

      const activeAssistant = await tx.teamResponsibilityAssignment.findFirst({
        where: { teamId, userId: targetUserId, role: "ASSISTANT", revokedAt: null },
        select: { id: true },
      });
      if (!activeAssistant) {
        await tx.teamResponsibilityAssignment.create({
          data: { teamId, userId: targetUserId, role: "ASSISTANT" },
        });
        await enqueueTeamActivityNotice(tx, {
          type: "TEAM_ASSISTANT_ASSIGNED",
          referenceId: teamId,
          actorUserId: coachUserId,
          recipientUserId: targetUserId,
        });
      }

      await tx.teamCapabilityGrant.updateMany({
        where: { teamId, userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      for (const capability of capabilities) {
        await tx.teamCapabilityGrant.upsert({
          where: { teamId_userId_capability: { teamId, userId: targetUserId, capability } },
          create: {
            teamId,
            userId: targetUserId,
            capability,
            grantedBy: coachUserId,
          },
          update: {
            revokedAt: null,
            grantedBy: coachUserId,
          },
        });
      }
    });
  }

  async revokeAssistant(teamId: string, targetUserId: string, actorUserId: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const revoked = await tx.teamResponsibilityAssignment.updateMany({
        where: { teamId, userId: targetUserId, role: "ASSISTANT", revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count)
        await enqueueTeamActivityNotice(tx, {
          type: "TEAM_ASSISTANT_REVOKED",
          referenceId: teamId,
          actorUserId,
          recipientUserId: targetUserId,
        });
      await tx.teamCapabilityGrant.updateMany({
        where: { teamId, userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  }

  async listActivePlayerIds(teamId: string): Promise<string[]> {
    const rows = await this.db.teamPlayer.findMany({
      where: { teamId, leftAt: null, active: true },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  getCurrentLineup(teamId: string) {
    return this.db.teamLineup.findFirst({
      where: { teamId, isCurrent: true, active: true },
      select: lineupSelect,
    });
  }

  async saveCurrentLineup(userId: string, teamId: string, input: TeamLineupInput) {
    return this.db.$transaction(async (tx) => {
      const current = await tx.teamLineup.findFirst({
        where: { teamId, isCurrent: true, active: true },
        select: { id: true, published: true },
      });

      const updateExisting = current && (!current.published || input.published);
      if (updateExisting) {
        await tx.teamLineupSlot.deleteMany({ where: { lineupId: current.id } });
        return tx.teamLineup.update({
          where: { id: current.id },
          data: {
            name: input.name,
            formation: input.formation,
            matchFormat: input.matchFormat,
            published: input.published,
            slots: { create: lineupSlots(input) },
          },
          select: lineupSelect,
        });
      }

      if (current) {
        await tx.teamLineup.update({ where: { id: current.id }, data: { isCurrent: false } });
      }

      return tx.teamLineup.create({
        data: {
          teamId,
          name: input.name,
          formation: input.formation,
          matchFormat: input.matchFormat,
          published: input.published,
          isCurrent: true,
          createdByUserId: userId,
          slots: { create: lineupSlots(input) },
        },
        select: lineupSelect,
      });
    });
  }

  async publicTeamIdsInCountry(country: CountryCode) {
    const teams = await this.db.team.findMany({
      where: { ...publicTeamWhere(), country },
      select: { id: true },
    });
    return teams.map(({ id }) => id);
  }

  async publicFixtures(cursor?: string, live = false, filters: FixtureFilters = {}) {
    const date = filters.season === undefined ? undefined : fixtureSeasonBounds(filters.season);
    const and: Prisma.TeamChallengeWhereInput[] = [];
    if (filters.country) {
      const team = { ...publicTeamWhere(), country: filters.country };
      and.push({ OR: [{ challengerTeam: team }, { challengedTeam: team }] });
    }
    if (filters.venueCountry) {
      const venueCountry = filters.venueCountry;
      const currentGameVenue = {
        OR: [
          { placeId: { not: null }, place: { is: { countryCode: venueCountry } } },
          { placeId: null, venueCountryCode: venueCountry },
        ],
      } satisfies Prisma.TeamGameWhereInput;
      const proposedChallengeVenue = {
        OR: [
          { placeId: { not: null }, place: { is: { countryCode: venueCountry } } },
          { placeId: null, venueCountryCode: venueCountry },
        ],
      } satisfies Prisma.TeamChallengeWhereInput;
      and.push({
        OR: [{ game: { is: currentGameVenue } }, { game: null, ...proposedChallengeVenue }],
      });
    }
    if (filters.teamId) {
      and.push({
        OR: [{ challengerTeamId: filters.teamId }, { challengedTeamId: filters.teamId }],
      });
    }
    if (filters.official) {
      and.push({ game: { status: "COMPLETED", officialResults: { some: {} } } });
    }
    if (date || filters.format) {
      const format = filters.format ? { format: filters.format } : {};
      and.push({
        OR: [
          { game: null, ...format, ...(date ? { proposedAt: date } : {}) },
          { game: { ...format, ...(date ? { scheduledAt: date } : {}) } },
        ],
      });
    }
    const rows = await this.db.teamChallenge.findMany({
      where: {
        ...(cursor ? { id: { lt: cursor } } : {}),
        ...(and.length ? { AND: and } : {}),
        ...(live ? { game: { status: "CONFIRMED", broadcastLink: { not: null } } } : {}),
      },
      orderBy: { id: "desc" },
      take: 31,
      select: fixtureSelect,
    });
    return {
      items: await this.projectFixtures(rows.slice(0, 30)),
      nextCursor: rows.length > 30 ? rows[29]!.id : null,
    };
  }

  async publicFixture(kind: "challenge" | "game", id: string) {
    const row = await this.db.teamChallenge.findFirst({
      where: kind === "challenge" ? { id } : { game: { id } },
      select: fixtureSelect,
    });
    return row ? (await this.projectFixtures([row]))[0]! : null;
  }

  private async projectFixtures(rows: FixtureRow[]): Promise<PublicTeamFixture[]> {
    const ids = [...new Set(rows.flatMap((row) => [row.challengerTeamId, row.challengedTeamId]))];
    const teams = new Map((await this.getPublicIdentities(ids)).map((team) => [team.id, team]));
    return rows.map((row) => {
      const { game } = row;
      const venue = game ?? row;
      const venueCity = venue.placeId ? venue.place?.city : venue.venueCity;
      const venueCountryCode = venue.placeId ? venue.place?.countryCode : venue.venueCountryCode;
      const result = game?.officialResults[0];
      return {
        id: row.id,
        kind: "challenge",
        gameId: game?.id ?? null,
        tournament: null,
        home: teams.get(row.challengerTeamId) ?? null,
        away: teams.get(row.challengedTeamId) ?? null,
        format: game?.format ?? row.format,
        startsAt: (game ? game.scheduledAt : row.proposedAt)?.toISOString() ?? null,
        status: game?.status ?? row.status,
        score: result ? { home: result.homeScore, away: result.awayScore } : null,
        ...(venueCity && { venueCity }),
        ...(venueCountryCode && { venueCountryCode }),
        inProgress: Boolean(
          game?.status === "CONFIRMED" &&
          game.officiatingMatch &&
          !["READY", "FULL_TIME"].includes(game.officiatingMatch.phase),
        ),
        stream:
          game?.status === "CONFIRMED" && game.broadcastLink
            ? parseStreamLink(game.broadcastLink)
            : null,
      };
    });
  }

  private broadcastAccess(id: string, userId: string): Prisma.TeamGameWhereInput {
    const OR = this.capabilityTeamFilters(userId, "MANAGE_TEAM_EVENTS");
    return {
      id,
      kind: "CHALLENGE",
      challengeId: { not: null },
      status: "CONFIRMED",
      OR: [{ homeTeam: { OR } }, { awayTeam: { OR } }],
    };
  }

  gameBroadcast(id: string, userId: string) {
    return this.db.teamGame.findFirst({
      where: this.broadcastAccess(id, userId),
      select: { broadcastLink: true },
    });
  }

  async setGameBroadcast(id: string, userId: string, broadcastLink: string | null) {
    const updated = await this.db.teamGame.updateMany({
      where: this.broadcastAccess(id, userId),
      data: { broadcastLink },
    });
    return updated.count === 1;
  }

  createChallenge(userId: string, input: TeamChallengeCreateInput) {
    return this.db.$transaction(async (tx) => {
      const challenge = await tx.teamChallenge.create({
        data: {
          challengerTeamId: input.challengerTeamId,
          challengedTeamId: input.challengedTeamId,
          format: input.format,
          proposedAt: input.proposedAt ? new Date(input.proposedAt) : null,
          proposedEndsAt: input.proposedEndsAt ? new Date(input.proposedEndsAt) : null,
          placeId: input.placeId ?? null,
          venueName: input.placeId ? null : (input.venueName ?? null),
          address: input.placeId ? null : (input.address ?? null),
          venueCity: input.placeId || !input.address ? null : (input.venueCity ?? null),
          venueCountryCode:
            input.placeId || !input.address ? null : (input.venueCountryCode ?? null),
          createdByUserId: userId,
          ...(input.message !== undefined ? { message: input.message } : {}),
        },
        include: {
          challengerTeam: { select: challengeTeamSelect },
          challengedTeam: { select: challengeTeamSelect },
          place: { select: gamePlaceSelect },
        },
      });
      await enqueueTeamActivityNotice(tx, {
        type: "TEAM_CHALLENGE_RECEIVED",
        referenceId: challenge.id,
        actorUserId: userId,
      });
      return challenge;
    });
  }

  getChallenge(challengeId: string) {
    return this.db.teamChallenge.findUnique({
      where: { id: challengeId },
      select: { id: true, challengerTeamId: true, challengedTeamId: true, status: true },
    });
  }

  getChallengeForUser(challengeId: string, userId: string) {
    return this.db.teamChallenge.findFirst({
      where: { id: challengeId, OR: this.challengeViewFilters(userId) },
      include: {
        challengerTeam: { select: challengeTeamSelect },
        challengedTeam: { select: challengeTeamSelect },
        place: { select: gamePlaceSelect },
        game: { include: { place: { select: gamePlaceSelect } } },
      },
    });
  }

  async listIncoming(userId: string, limit: number) {
    const rows = await this.db.teamChallenge.findMany({
      where: {
        challengedTeam: { OR: this.capabilityTeamFilters(userId, "RESPOND_TO_CHALLENGE") },
      },
      include: {
        challengerTeam: { select: challengeTeamCardSelect },
        challengedTeam: { select: challengeTeamCardSelect },
        place: { select: gamePlaceSelect },
        game: { include: { place: { select: gamePlaceSelect } } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((row) => withCardCrests(row, ["challengerTeam", "challengedTeam"] as const));
  }

  async listOutgoing(userId: string, limit: number) {
    const rows = await this.db.teamChallenge.findMany({
      where: {
        OR: [
          { challengerTeam: { OR: this.capabilityTeamFilters(userId, "CREATE_CHALLENGE") } },
          {
            status: "ACCEPTED",
            challengerTeam: { OR: this.capabilityTeamFilters(userId, "RESPOND_TO_CHALLENGE") },
          },
        ],
      },
      include: {
        challengerTeam: { select: challengeTeamCardSelect },
        challengedTeam: { select: challengeTeamCardSelect },
        place: { select: gamePlaceSelect },
        game: { include: { place: { select: gamePlaceSelect } } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((row) => withCardCrests(row, ["challengerTeam", "challengedTeam"] as const));
  }

  async declineChallenge(challengeId: string, actorUserId: string) {
    return this.db.$transaction(async (tx) => {
      const transitioned = await tx.teamChallenge.updateMany({
        where: { id: challengeId, status: "PENDING" },
        data: { status: "DECLINED" },
      });
      const current = await tx.teamChallenge.findUnique({ where: { id: challengeId } });
      if (transitioned.count === 1)
        await enqueueTeamActivityNotice(tx, {
          type: "TEAM_CHALLENGE_DECLINED",
          referenceId: challengeId,
          actorUserId,
        });
      return current?.status === "DECLINED" ? current : null;
    });
  }

  async cancelChallenge(challengeId: string) {
    const transitioned = await this.db.teamChallenge.updateMany({
      where: { id: challengeId, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    if (transitioned.count === 1) {
      return this.db.teamChallenge.findUnique({ where: { id: challengeId } });
    }
    const current = await this.db.teamChallenge.findUnique({ where: { id: challengeId } });
    return current?.status === "CANCELLED" ? current : null;
  }

  listMessages(challengeId: string) {
    return this.db.teamChallengeMessage.findMany({
      where: { challengeId },
      include: {
        author: { select: { presentation: true } },
        senderTeam: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
    });
  }

  createMessage(challengeId: string, userId: string, senderTeamId: string, body: string) {
    return this.db.teamChallengeMessage.create({
      data: { challengeId, authorUserId: userId, senderTeamId, body },
    });
  }

  async listGames(userId: string, limit: number) {
    const rows = await this.db.teamGame.findMany({
      where: {
        OR: [
          { homeTeam: { OR: this.managedTeamFilters(userId) } },
          { awayTeam: { OR: this.managedTeamFilters(userId) } },
        ],
      },
      include: {
        homeTeam: { select: gameTeamCardSelect },
        awayTeam: { select: gameTeamCardSelect },
        place: { select: gamePlaceSelect },
        challenge: { select: gameChallengeSelect },
      },
      orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
      take: limit,
    });
    const played = await this.completedGameCounts(
      rows.flatMap((row) => [row.homeTeam.id, row.awayTeam.id]),
    );
    return rows.map((row) => {
      const withMeta = (team: (typeof row)["homeTeam"]) => {
        const { community, responsibilities, ...rest } = team;
        return {
          ...rest,
          gamesPlayed: played.get(team.id) ?? 0,
          coach: responsibilities[0]?.user.presentation ?? null,
          community: community?.visibility === "PUBLIC" ? { name: community.name } : null,
        };
      };
      return withCardCrests(
        { ...row, homeTeam: withMeta(row.homeTeam), awayTeam: withMeta(row.awayTeam) },
        ["homeTeam", "awayTeam"] as const,
      );
    });
  }

  /** Completed games per Team (a neutral count: no results or points). */
  private async completedGameCounts(teamIds: readonly string[]) {
    const ids = [...new Set(teamIds)];
    const [asHome, asAway] = await Promise.all([
      this.db.teamGame.groupBy({
        by: ["homeTeamId"],
        where: { status: "COMPLETED", homeTeamId: { in: ids } },
        _count: { _all: true },
      }),
      this.db.teamGame.groupBy({
        by: ["awayTeamId"],
        where: { status: "COMPLETED", awayTeamId: { in: ids } },
        _count: { _all: true },
      }),
    ]);
    const counts = new Map<string, number>();
    for (const row of asHome) counts.set(row.homeTeamId, row._count._all);
    for (const row of asAway) {
      counts.set(row.awayTeamId, (counts.get(row.awayTeamId) ?? 0) + row._count._all);
    }
    return counts;
  }

  async getGame(gameId: string, userId: string) {
    const game = await this.db.teamGame.findFirst({
      where: {
        id: gameId,
        OR: [
          { homeTeam: { OR: this.managedTeamFilters(userId) } },
          { awayTeam: { OR: this.managedTeamFilters(userId) } },
        ],
      },
      include: {
        homeTeam: { select: challengeTeamCardSelect },
        awayTeam: { select: challengeTeamCardSelect },
        place: { select: gamePlaceSelect },
        challenge: { select: gameChallengeSelect },
      },
    });
    return game && withCardCrests(game, ["homeTeam", "awayTeam"] as const);
  }

  private managedTeamFilters(userId: string): Prisma.TeamWhereInput[] {
    return [
      { responsibilities: { some: { userId, revokedAt: null } } },
      {
        community: {
          memberships: { some: { userId, leftAt: null, role: { in: ["FOUNDER", "COACH"] } } },
        },
      },
    ];
  }

  private capabilityTeamFilters(
    userId: string,
    capability: TeamCapabilityInput,
  ): Prisma.TeamWhereInput[] {
    return teamCapabilityTeamFilters(userId, capability);
  }

  private challengeViewFilters(userId: string): Prisma.TeamChallengeWhereInput[] {
    return [
      { challengerTeam: { OR: this.capabilityTeamFilters(userId, "CREATE_CHALLENGE") } },
      { challengedTeam: { OR: this.capabilityTeamFilters(userId, "RESPOND_TO_CHALLENGE") } },
      {
        status: "ACCEPTED",
        challengerTeam: { OR: this.capabilityTeamFilters(userId, "RESPOND_TO_CHALLENGE") },
      },
    ];
  }
}
