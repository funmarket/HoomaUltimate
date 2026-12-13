import type { PrismaClient } from "@hooma/database";
import { normalizeUsername } from "../domain/normalization.js";
import type {
  ArenaChallengeIdentity,
  ArenaChallengeIdentityReader,
} from "../application/arena-challenge-identity.reader.js";

/**
 * Internal Identity projection for Arena's private direct-challenge flow. The Arena application
 * calls `readAuthorizedParticipants` only after its repository has verified the viewer is a party.
 */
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
      select: { userId: true, username: true, displayName: true, photoUrl: true },
    });
  }
}
