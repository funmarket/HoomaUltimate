import type { PrismaClient } from "@hooma/database";
import { normalizeUsername } from "../domain/normalization.js";
import type {
  ArenaChallengeIdentity,
  ArenaChallengeIdentityReader,
} from "../application/arena-challenge-identity.reader.js";

const card = { userId: true, username: true, displayName: true, photoUrl: true } as const;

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
      where: {
        userId: { in: [...new Set(userIds)] },
        user: {
          sanctionsReceived: {
            none: {
              actionType: { in: ["RED_CARD_BAN", "TEMPORARY_BAN", "ACCOUNT_DISABLED"] },
              clearedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
          },
        },
      },
      select: card,
    });
  }
}
