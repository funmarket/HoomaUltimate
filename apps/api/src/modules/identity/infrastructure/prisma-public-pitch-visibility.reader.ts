import type { PrismaClient } from "@hooma/database";
import type { PublicPitchVisibilityReader } from "../application/public-pitch-visibility.reader.js";

export class PrismaPublicPitchVisibilityReader implements PublicPitchVisibilityReader {
  constructor(private readonly db: PrismaClient) {}

  async forUsername(username: string) {
    const row = await this.db.userPresentation.findUnique({
      where: { username: username.trim().toLowerCase() },
      select: { userId: true, showPitchOwnershipOnPublicProfile: true },
    });
    return row
      ? { userId: row.userId, showOwnership: row.showPitchOwnershipOnPublicProfile }
      : null;
  }
}
