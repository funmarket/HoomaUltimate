import type { PrismaClient } from "@hooma/database";
import type {
  UserPresentationReader,
  UserPresentationSummary,
  UsernameReader,
} from "../application/user-presentation.reader.js";

export class PrismaUserPresentationReader implements UserPresentationReader, UsernameReader {
  constructor(private readonly db: PrismaClient) {}

  async findByUserIds(userIds: readonly string[]): Promise<readonly UserPresentationSummary[]> {
    if (!userIds.length) return [];

    return this.db.userPresentation.findMany({
      where: { userId: { in: [...new Set(userIds)] } },
      select: { userId: true, displayName: true, username: true, photoUrl: true },
    });
  }

  findByUsername(username: string): Promise<UserPresentationSummary | null> {
    return this.db.userPresentation.findUnique({
      where: { username: username.trim().toLowerCase() },
      select: { userId: true, displayName: true, username: true, photoUrl: true },
    });
  }
}
