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
export class PrismaArenaChallengeIdentityReader implements ArenaChallengeIdentityReader {
  constructor(private readonly database: PrismaClient) {}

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
