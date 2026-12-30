import type { TelegramIdentityInput } from "@hooma/auth";
import { homeLocationSchema, type HomeLocation, type UserModerationStatus } from "@hooma/contracts";
import { Prisma, type PrismaClient } from "@hooma/database";
import { replaceProfilePhoto } from "./prisma-avatar.repository.js";
import {
  interfaceLanguageSchema,
  type InterfaceLanguage,
} from "@hooma/contracts/interface-language";
import type { ProfileIdentity } from "@hooma/contracts/profile";
import type {
  IdentityRepository,
  LoginMethodsRecord,
  MeRecord,
  ProfileRecord,
  ProfileWriteInput,
  PublicProfileRecord,
  SessionRecord,
  TelegramLinkResult,
  WebCredentialRecord,
} from "../application/identity.repository.js";

/** Stored for members of the former gaming product. Kept as it is, and never read out. */
const RETIRED_IDENTITY = "GAMER";
const currentIdentities = (stored: readonly (ProfileIdentity | typeof RETIRED_IDENTITY)[]) =>
  stored.filter((identity): identity is ProfileIdentity => identity !== RETIRED_IDENTITY);

async function saveHomeLocation(
  tx: Prisma.TransactionClient,
  userId: string,
  location: HomeLocation | null | undefined,
) {
  if (location === undefined) return;
  if (location === null) {
    await tx.userHomeLocation.deleteMany({ where: { userId } });
  } else {
    await tx.userHomeLocation.upsert({
      where: { userId },
      create: { userId, ...location },
      update: location,
    });
  }
}

export class PrismaIdentityRepository implements IdentityRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly publicTeamFilter: Prisma.TeamWhereInput,
    private readonly countPublicPlayGames?: (userId: string) => Promise<number>,
    private readonly playAttendanceTotals?: (
      userId: string,
    ) => Promise<{ attended: number; noShows: number }>,
    private readonly playHoomaScore?: (userId: string) => Promise<{
      overallRating: number;
      scoreHasOutcomes: boolean;
      goalsScored: number | null;
      cardTotals: NonNullable<PublicProfileRecord["cardTotals"]>;
    }>,
  ) {}

  async recordActiveDay(userId: string): Promise<void> {
    // One statement couples current eligibility with the insert. The account/day key handles retries.
    await this.db.$executeRaw`
      INSERT INTO "UserActiveDay" ("userId", "day")
      SELECT person.id, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
      FROM "User" person
      WHERE person.id = ${userId}
        AND (
          ('PLAYER' = ANY(person.identities) AND EXISTS (
            SELECT 1 FROM "PlayerProfile" player WHERE player."userId" = person.id
          ))
          OR 'ATHLETE' = ANY(person.identities)
          OR EXISTS (
            SELECT 1 FROM "ArenaAthletePassport" passport
            WHERE passport."userId" = person.id AND cardinality(passport.sports) > 0
          )
          OR EXISTS (
            SELECT 1 FROM "ArenaEnrollment" enrollment
            WHERE enrollment."userId" = person.id AND enrollment."withdrawnAt" IS NULL
          )
        )
      ON CONFLICT ("userId", "day") DO NOTHING
    `;
  }

  async createWebIdentity(input: {
    loginUsername: string;
    passwordHash: string;
    email: string | null;
    displayUsername: string;
    displayName: string;
    homeLocation?: HomeLocation | null | undefined;
  }): Promise<string> {
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.create({ data: {} });
      await tx.userPresentation.create({
        data: {
          userId: user.id,
          username: input.displayUsername,
          displayName: input.displayName,
        },
      });
      await saveHomeLocation(tx, user.id, input.homeLocation);
      await tx.webCredential.create({
        data: {
          userId: user.id,
          loginUsername: input.loginUsername,
          passwordHash: input.passwordHash,
          email: input.email,
        },
      });
      return user.id;
    });
  }

  async createWebCredentialForUser(input: {
    userId: string;
    loginUsername: string;
    passwordHash: string;
    email: string | null;
  }): Promise<void> {
    await this.db.webCredential.create({
      data: {
        userId: input.userId,
        loginUsername: input.loginUsername,
        passwordHash: input.passwordHash,
        email: input.email,
      },
    });
  }

  findWebCredential(loginUsername: string): Promise<WebCredentialRecord | null> {
    return this.db.webCredential.findUnique({
      where: { loginUsername },
      select: {
        userId: true,
        passwordHash: true,
        failedLoginCount: true,
        lockedUntil: true,
      },
    });
  }

  async recordLoginFailure(
    userId: string,
    failedLoginCount: number,
    lockedUntil: Date | null,
  ): Promise<void> {
    await this.db.webCredential.update({
      where: { userId },
      data: { failedLoginCount, lockedUntil },
    });
  }

  async recordLoginSuccess(userId: string): Promise<void> {
    await this.db.webCredential.update({
      where: { userId },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
  }

  async createSession(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.db.webSession.create({ data: { userId, tokenHash, expiresAt } });
  }

  findActiveSession(tokenHash: string): Promise<SessionRecord | null> {
    return this.db.webSession.findFirst({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { userId: true },
    });
  }

  async revokeSession(tokenHash: string): Promise<void> {
    await this.db.webSession.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async findTelegramUserId(telegramUserId: bigint): Promise<string | null> {
    const identity = await this.db.telegramIdentity.findUnique({
      where: { telegramUserId },
      select: { userId: true },
    });
    return identity?.userId ?? null;
  }

  async upsertTelegramIdentity(
    input: TelegramIdentityInput,
    homeLocation?: HomeLocation | null,
  ): Promise<string> {
    const existing = await this.db.telegramIdentity.findUnique({
      where: { telegramUserId: input.telegramUserId },
      select: { userId: true },
    });
    if (existing) {
      await this.refreshTelegramIdentity(existing.userId, input);
      return existing.userId;
    }

    try {
      return await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({ data: {} });
        await tx.telegramIdentity.create({
          data: telegramIdentityData(user.id, input),
        });
        const username = await this.uniqueTelegramUsername(tx, input);
        await tx.userPresentation.create({
          data: {
            userId: user.id,
            username,
            displayName:
              [input.firstName, input.lastName].filter(Boolean).join(" ").trim() ||
              input.username ||
              "HOOMA member",
            photoUrl: input.photoUrl ?? null,
          },
        });
        await saveHomeLocation(tx, user.id, homeLocation);
        return user.id;
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const concurrent = await this.db.telegramIdentity.findUnique({
        where: { telegramUserId: input.telegramUserId },
        select: { userId: true },
      });
      if (!concurrent) throw error;
      await this.refreshTelegramIdentity(concurrent.userId, input);
      return concurrent.userId;
    }
  }

  async findLoginMethods(userId: string): Promise<LoginMethodsRecord | null> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        webCredential: { select: { loginUsername: true, email: true } },
        telegramIdentity: { select: { telegramUsername: true } },
      },
    });
    if (!user) return null;
    return {
      web: user.webCredential,
      telegram: user.telegramIdentity,
    };
  }

  async attachTelegramIdentityToUser(
    userId: string,
    input: TelegramIdentityInput,
  ): Promise<TelegramLinkResult> {
    return this.db.$transaction(async (tx) => {
      const existingTelegram = await tx.telegramIdentity.findUnique({
        where: { telegramUserId: input.telegramUserId },
        select: { userId: true },
      });
      if (existingTelegram && existingTelegram.userId !== userId) {
        return { kind: "telegram_conflict" };
      }

      const targetTelegram = await tx.telegramIdentity.findUnique({
        where: { userId },
        select: { telegramUserId: true },
      });
      if (targetTelegram && targetTelegram.telegramUserId !== input.telegramUserId) {
        return { kind: "account_conflict" };
      }

      if (targetTelegram) {
        await tx.telegramIdentity.update({
          where: { userId },
          data: telegramIdentityRefreshData(input),
        });
      } else {
        await tx.telegramIdentity.create({
          data: telegramIdentityData(userId, input),
        });
      }
      return { kind: "linked", userId };
    });
  }

  async findPublicProfile(username: string): Promise<PublicProfileRecord | null> {
    const presentation = await this.db.userPresentation.findUnique({
      where: { username },
      select: {
        userId: true,
        username: true,
        displayName: true,
        photoUrl: true,
        bio: true,
        refereeDirectoryOptIn: true,
        user: {
          select: {
            identities: true,
            sanctionsReceived: {
              where: activeDisableSanction(new Date()),
              take: 1,
              select: { id: true },
            },
            playerProfile: {
              select: { skillLevel: true, preferredPositions: true, overallRating: true },
            },
            teamPlayers: {
              where: { leftAt: null, active: true, team: this.publicTeamFilter },
              orderBy: { joinedAt: "asc" },
              select: {
                team: {
                  select: { id: true, name: true, slug: true, badgeUrl: true },
                },
              },
            },
          },
        },
      },
    });
    if (!presentation) return null;
    // Referee discovery and public card fields require a separate affirmative choice.
    const identities = currentIdentities(presentation.user.identities).filter(
      (identity) => identity !== "REFEREE",
    );
    const refereeHireAvailable =
      presentation.refereeDirectoryOptIn &&
      presentation.user.identities.includes("REFEREE") &&
      presentation.user.sanctionsReceived.length === 0;
    const playGamesOrganized = await this.countPublicPlayGames?.(presentation.userId);
    const playAttendance = await this.playAttendanceTotals?.(presentation.userId);
    const playHoomaScore =
      identities.includes("PLAYER") && presentation.user.playerProfile
        ? await this.playHoomaScore?.(presentation.userId)
        : undefined;
    return {
      ...(playGamesOrganized !== undefined && { playGamesOrganized }),
      ...(playAttendance !== undefined && { playAttendance }),
      ...(refereeHireAvailable && { refereeHireAvailable: true as const }),
      ...(playHoomaScore && {
        cardTotals: playHoomaScore.cardTotals,
        goalsScored: playHoomaScore.goalsScored,
        scoreHasOutcomes: playHoomaScore.scoreHasOutcomes,
      }),
      presentation: {
        username: presentation.username,
        displayName: presentation.displayName,
        photoUrl: presentation.photoUrl,
        bio: presentation.bio,
      },
      identities,
      player:
        identities.includes("PLAYER") && presentation.user.playerProfile
          ? {
              ...presentation.user.playerProfile,
              ...(playHoomaScore && { overallRating: playHoomaScore.overallRating }),
            }
          : null,
      teams: presentation.user.teamPlayers.map((row) => row.team),
    };
  }

  searchActivePresentations(query: string) {
    // Prisma's LIKE filters accept wildcard syntax; a picker query is always literal.
    const search = query.replace(/[\\%_]/g, "\\$&");
    return this.db.userPresentation.findMany({
      where: {
        OR: [
          { username: { startsWith: search, mode: "insensitive" } },
          { displayName: { contains: search, mode: "insensitive" } },
        ],
        user: {
          sanctionsReceived: { none: activeDisableSanction(new Date()) },
        },
      },
      select: { username: true, displayName: true },
      orderBy: { username: "asc" },
      take: 12,
    });
  }

  async listReferees(cursor?: string) {
    const rows = await this.db.userPresentation.findMany({
      where: {
        refereeDirectoryOptIn: true,
        user: {
          identities: { has: "REFEREE" },
          sanctionsReceived: { none: activeDisableSanction(new Date()) },
        },
        ...(cursor === undefined ? {} : { username: { gt: cursor } }),
      },
      select: { username: true, displayName: true, photoUrl: true },
      orderBy: { username: "asc" },
      take: 51,
    });
    const items = rows.slice(0, 50);
    return { items, nextCursor: rows.length > 50 ? (items.at(-1)?.username ?? null) : null };
  }

  async findProfile(userId: string): Promise<ProfileRecord | null> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        identities: true,
        presentation: {
          select: {
            username: true,
            displayName: true,
            photoUrl: true,
            bio: true,
            refereeDirectoryOptIn: true,
            homeLocation: { select: { countryCode: true, city: true } },
          },
        },
        playerProfile: {
          select: { skillLevel: true, preferredPositions: true, overallRating: true },
        },
      },
    });
    if (!user?.presentation) return null;
    const { refereeDirectoryOptIn, homeLocation, ...presentation } = user.presentation;
    return {
      id: user.id,
      presentation,
      homeLocation: homeLocation === null ? null : homeLocationSchema.parse(homeLocation),
      refereeDirectoryOptIn: user.identities.includes("REFEREE") && refereeDirectoryOptIn,
      identities: currentIdentities(user.identities),
      player: user.identities.includes("PLAYER") ? user.playerProfile : null,
    };
  }

  async addProfileIdentity(userId: string, identity: ProfileIdentity): Promise<void> {
    await this.db.$executeRaw(
      Prisma.sql`
        UPDATE "User"
        SET "identities" = array_append("identities", CAST(${identity} AS "ProfileIdentity")),
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "id" = ${userId}
          AND NOT (CAST(${identity} AS "ProfileIdentity") = ANY("identities"))
      `,
    );
  }

  async updateProfile(userId: string, input: ProfileWriteInput): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await replaceProfilePhoto(tx, userId, input.photoUrl);
      await tx.userPresentation.update({
        where: { userId },
        data: {
          username: input.username,
          displayName: input.displayName,
          bio: input.bio,
          ...(!input.identities.includes("REFEREE")
            ? { refereeDirectoryOptIn: false }
            : input.refereeDirectoryOptIn === undefined
              ? {}
              : { refereeDirectoryOptIn: input.refereeDirectoryOptIn }),
        },
      });
      await saveHomeLocation(tx, userId, input.homeLocation);
      const { identities: stored } = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { identities: true },
      });
      await tx.user.update({
        where: { id: userId },
        data: {
          identities: [...input.identities, ...stored.filter((one) => one === RETIRED_IDENTITY)],
        },
      });
      if (input.identities.includes("PLAYER") && input.player) {
        await tx.playerProfile.upsert({
          where: { userId },
          create: {
            userId,
            skillLevel: input.player.skillLevel,
            preferredPositions: input.player.preferredPositions,
          },
          update: {
            skillLevel: input.player.skillLevel,
            preferredPositions: input.player.preferredPositions,
          },
        });
      }
    });
  }

  async updatePresentation(
    userId: string,
    input: {
      username: string;
      displayName: string;
      photoUrl: string | null;
      bio: string | null;
    },
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await replaceProfilePhoto(tx, userId, input.photoUrl);
      await tx.userPresentation.update({
        where: { userId },
        data: { username: input.username, displayName: input.displayName, bio: input.bio },
      });
    });
  }

  async getProfileVisibility(userId: string) {
    return this.db.userPresentation.findUnique({
      where: { userId },
      select: {
        showDriverStatusOnPublicProfile: true,
        showDriverVehicleOnPublicProfile: true,
        showPitchOwnershipOnPublicProfile: true,
      },
    });
  }

  async updateProfileVisibility(
    userId: string,
    input: {
      showDriverStatusOnPublicProfile?: boolean | undefined;
      showDriverVehicleOnPublicProfile?: boolean | undefined;
      showPitchOwnershipOnPublicProfile?: boolean | undefined;
    },
  ): Promise<boolean> {
    const updated = await this.db.userPresentation.updateMany({
      where: { userId },
      data: {
        ...(input.showDriverStatusOnPublicProfile === undefined
          ? {}
          : { showDriverStatusOnPublicProfile: input.showDriverStatusOnPublicProfile }),
        ...(input.showDriverVehicleOnPublicProfile === undefined
          ? {}
          : { showDriverVehicleOnPublicProfile: input.showDriverVehicleOnPublicProfile }),
        ...(input.showPitchOwnershipOnPublicProfile === undefined
          ? {}
          : { showPitchOwnershipOnPublicProfile: input.showPitchOwnershipOnPublicProfile }),
      },
    });
    return updated.count === 1;
  }

  async findMe(userId: string): Promise<MeRecord | null> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        interfaceLanguage: true,
        presentation: {
          select: { username: true, displayName: true, photoUrl: true, bio: true },
        },
        platformRoles: {
          where: { revokedAt: null, role: "PLATFORM_ADMIN" },
          select: { role: true },
        },
        appManagerGrants: {
          where: { revokedAt: null },
          select: { capability: true },
          orderBy: { capability: "asc" },
        },
        communityMemberships: {
          where: { leftAt: null },
          select: {
            role: true,
            community: { select: { id: true, name: true, slug: true } },
          },
          orderBy: { joinedAt: "asc" },
        },
        athletesMemberships: {
          where: { leftAt: null },
          select: {
            role: true,
            athletesCommunity: { select: { id: true, name: true, slug: true } },
          },
        },
        teamPlayers: {
          where: { leftAt: null },
          select: {
            team: { select: { id: true, name: true, slug: true, badgeUrl: true } },
          },
        },
        teamResponsibilities: {
          where: { revokedAt: null },
          select: {
            role: true,
            team: { select: { id: true, name: true, slug: true, badgeUrl: true } },
          },
        },
        teamCapabilityGrants: {
          where: { revokedAt: null },
          select: { teamId: true, capability: true },
        },
        sanctionsReceived: {
          select: { actionType: true, expiresAt: true, clearedAt: true },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!user?.presentation) return null;

    const teamMap = new Map<
      string,
      {
        id: string;
        name: string;
        slug: string;
        badgeUrl: string | null;
        isPlayer: boolean;
        responsibilities: ("COACH" | "ASSISTANT")[];
        capabilities: (
          | "EDIT_TEAM"
          | "MANAGE_ROSTER"
          | "MANAGE_LINEUP"
          | "CREATE_CHALLENGE"
          | "RESPOND_TO_CHALLENGE"
          | "MANAGE_TEAM_EVENTS"
        )[];
      }
    >();

    for (const row of user.teamPlayers) {
      teamMap.set(row.team.id, {
        ...row.team,
        isPlayer: true,
        responsibilities: [],
        capabilities: [],
      });
    }
    for (const row of user.teamResponsibilities) {
      const existingTeam = teamMap.get(row.team.id) ?? {
        ...row.team,
        isPlayer: false,
        responsibilities: [],
        capabilities: [],
      };
      if (!existingTeam.responsibilities.includes(row.role)) {
        existingTeam.responsibilities.push(row.role);
      }
      teamMap.set(row.team.id, existingTeam);
    }
    for (const grant of user.teamCapabilityGrants) {
      const existingTeam = teamMap.get(grant.teamId);
      if (existingTeam && !existingTeam.capabilities.includes(grant.capability)) {
        existingTeam.capabilities.push(grant.capability);
      }
    }

    const interfaceLanguage = interfaceLanguageSchema.safeParse(user.interfaceLanguage);
    return {
      id: user.id,
      presentation: user.presentation,
      interfaceLanguage: interfaceLanguage.success ? interfaceLanguage.data : null,
      platformRoles: user.platformRoles.map(() => "PLATFORM_ADMIN" as const),
      managerCapabilities: user.appManagerGrants.map((grant) => grant.capability),
      moderation: moderationStatusFromRows(user.sanctionsReceived ?? [], new Date()),
      communities: user.communityMemberships.map((membership) => ({
        ...membership.community,
        role: membership.role,
      })),
      athletesCommunities: user.athletesMemberships.map((membership) => ({
        ...membership.athletesCommunity,
        role: membership.role,
      })),
      teams: [...teamMap.values()],
    };
  }

  async setInterfaceLanguage(userId: string, language: InterfaceLanguage): Promise<boolean> {
    const result = await this.db.user.updateMany({
      where: { id: userId },
      data: { interfaceLanguage: language },
    });
    return result.count === 1;
  }

  async findModerationStatus(userId: string): Promise<UserModerationStatus> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        sanctionsReceived: {
          select: { actionType: true, expiresAt: true, clearedAt: true },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    return moderationStatusFromRows(user?.sanctionsReceived ?? [], new Date());
  }

  private async refreshTelegramIdentity(
    userId: string,
    input: TelegramIdentityInput,
  ): Promise<void> {
    await this.db.telegramIdentity.update({
      where: { userId },
      data: telegramIdentityRefreshData(input),
    });
  }

  private async uniqueTelegramUsername(
    tx: Prisma.TransactionClient,
    input: TelegramIdentityInput,
  ): Promise<string> {
    const base = (input.username || `tg_${input.telegramUserId.toString()}`)
      .replace(/[^a-zA-Z0-9_.-]/g, "_")
      .slice(0, 48)
      .toLowerCase();
    let candidate = base;
    let suffix = 0;
    while (
      await tx.userPresentation.findUnique({
        where: { username: candidate },
        select: { userId: true },
      })
    ) {
      suffix += 1;
      candidate = `${base}_${suffix}`.slice(0, 64);
    }
    return candidate;
  }
}

function telegramIdentityData(userId: string, input: TelegramIdentityInput) {
  return {
    userId,
    telegramUserId: input.telegramUserId,
    telegramUsername: input.username ?? null,
    firstName: input.firstName ?? null,
    lastName: input.lastName ?? null,
    photoUrl: input.photoUrl ?? null,
    languageCode: input.languageCode ?? null,
    isPremium: input.isPremium ?? false,
  };
}

type ModerationSanctionRow = {
  readonly actionType:
    "YELLOW_CARD_WARNING" | "RED_CARD_BAN" | "TEMPORARY_BAN" | "READ_ONLY" | "ACCOUNT_DISABLED";
  readonly expiresAt: Date | null;
  readonly clearedAt: Date | null;
};

function moderationStatusFromRows(
  sanctions: readonly ModerationSanctionRow[],
  now: Date,
): UserModerationStatus {
  const active = sanctions.filter(
    (sanction) => sanction.clearedAt === null && (!sanction.expiresAt || sanction.expiresAt > now),
  );
  const activeBan = active.find(
    (sanction) => sanction.actionType === "RED_CARD_BAN" || sanction.actionType === "TEMPORARY_BAN",
  );
  const activeReadOnly = active.find((sanction) => sanction.actionType === "READ_ONLY");
  return {
    yellowCardCount: sanctions.filter((sanction) => sanction.actionType === "YELLOW_CARD_WARNING")
      .length,
    isBanned: Boolean(activeBan),
    banExpiresAt: activeBan?.expiresAt?.toISOString() ?? null,
    isReadOnly: Boolean(activeReadOnly),
    readOnlyExpiresAt: activeReadOnly?.expiresAt?.toISOString() ?? null,
    isDisabled: active.some((sanction) => sanction.actionType === "ACCOUNT_DISABLED"),
  };
}

function telegramIdentityRefreshData(input: TelegramIdentityInput) {
  return {
    telegramUsername: input.username ?? null,
    firstName: input.firstName ?? null,
    lastName: input.lastName ?? null,
    photoUrl: input.photoUrl ?? null,
    languageCode: input.languageCode ?? null,
    isPremium: input.isPremium ?? false,
    lastAuthenticatedAt: new Date(),
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

function activeDisableSanction(now: Date): Prisma.UserSanctionWhereInput {
  return {
    actionType: "ACCOUNT_DISABLED",
    clearedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}
