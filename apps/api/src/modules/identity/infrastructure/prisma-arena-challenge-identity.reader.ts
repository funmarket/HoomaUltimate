import { publicTeamWhere } from "../../teams/infrastructure/public-team-visibility.js";
import type {
  LeaderboardPersonReader,
  RankingKind,
  RankingCandidate,
} from "../application/leaderboard-person.reader.js";
import type { PrismaClient } from "@hooma/database";
import { normalizeUsername } from "../domain/normalization.js";
import type {
  ArenaChallengeIdentity,
  ArenaChallengeIdentityReader,
} from "../application/arena-challenge-identity.reader.js";

const card = { userId: true, username: true, displayName: true, photoUrl: true } as const;

const BARRING = ["RED_CARD_BAN", "TEMPORARY_BAN", "ACCOUNT_DISABLED"] as const;
/** Not banned and not closed, at this moment. */
const inGoodStanding = () => ({
  sanctionsReceived: {
    none: {
      actionType: { in: [...BARRING] },
      clearedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
  },
});

/** Identity's projection for Arena: who may be read is documented on the port. */
export class PrismaArenaChallengeIdentityReader
  implements ArenaChallengeIdentityReader, LeaderboardPersonReader
{
  constructor(private readonly database: PrismaClient) {}

  async rankingCandidates(
    kind: RankingKind,
    after: string | null,
    limit: number,
  ): Promise<RankingCandidate[]> {
    const qualifying =
      kind === "players"
        ? { identities: { has: "PLAYER" as const }, playerProfile: { isNot: null } }
        : {
            OR: [
              { arenaAthletePassport: { publishedAt: { not: null }, sports: { isEmpty: false } } },
              {
                arenaEnrollment: {
                  shownAt: { not: null },
                  withdrawnAt: null,
                  sports: { some: {} },
                },
              },
            ],
          };
    const rows = await this.database.userPresentation.findMany({
      where: {
        ...(after
          ? kind === "players"
            ? { userId: { gt: after } }
            : { username: { gt: after } }
          : {}),
        user: { ...inGoodStanding(), ...qualifying },
      },
      take: limit,
      orderBy: kind === "players" ? { userId: "asc" } : { username: "asc" },
      select: {
        ...card,
        user: {
          select: {
            playerProfile: { select: { preferredPositions: true } },
            teamPlayers: {
              where: { active: true, leftAt: null, team: publicTeamWhere() },
              orderBy: { id: "asc" },
              take: 1,
              select: { team: { select: { name: true } } },
            },
            arenaAthletePassport: { select: { sports: true, publishedAt: true } },
            arenaEnrollment: {
              select: { shownAt: true, withdrawnAt: true, sports: { select: { sport: true } } },
            },
          },
        },
      },
    });
    return rows.map(({ user, ...row }) => {
      const passport = user.arenaAthletePassport;
      const enrollment = user.arenaEnrollment;
      return {
        ...row,
        positions: kind === "players" ? (user.playerProfile?.preferredPositions ?? []) : [],
        team: kind === "players" ? (user.teamPlayers[0]?.team.name ?? null) : null,
        sports:
          kind === "players"
            ? []
            : passport?.publishedAt && passport.sports.length
              ? passport.sports
              : enrollment?.shownAt && !enrollment.withdrawnAt
                ? enrollment.sports.map(({ sport }) => sport)
                : [],
        athleteHref: passport?.publishedAt ? "passport" : "profile",
      };
    });
  }

  async findUserIdByUsername(username: string): Promise<string | null> {
    const presentation = await this.database.userPresentation.findUnique({
      where: { username: normalizeUsername(username) },
      select: { userId: true },
    });
    return presentation?.userId ?? null;
  }

  async readAuthorizedParticipants(userIds: readonly string[]): Promise<ArenaChallengeIdentity[]> {
    if (!userIds.length) return [];
    return this.database.userPresentation.findMany({
      where: { userId: { in: [...new Set(userIds)] } },
      select: card,
    });
  }

  async readPublicAthletes(userIds: readonly string[]): Promise<ArenaChallengeIdentity[]> {
    if (!userIds.length) return [];
    return this.database.userPresentation.findMany({
      where: { userId: { in: [...new Set(userIds)] }, user: inGoodStanding() },
      select: card,
    });
  }

  async readPublicAthletesByUsername(
    usernames: readonly string[],
  ): Promise<ArenaChallengeIdentity[]> {
    if (!usernames.length) return [];
    return this.database.userPresentation.findMany({
      where: {
        username: { in: [...new Set(usernames.map(normalizeUsername))] },
        user: inGoodStanding(),
      },
      select: card,
    });
  }

  async findUserIdsByName(text: string): Promise<string[]> {
    const holds = { contains: text, mode: "insensitive" } as const;
    const found = await this.database.userPresentation.findMany({
      where: { OR: [{ displayName: holds }, { username: holds }] },
      select: { userId: true },
      take: 500,
    });
    return found.map(({ userId }) => userId);
  }
}
