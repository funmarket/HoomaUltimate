import type { PrismaClient } from "@hooma/database";
import type { VerifiedOwnedPlacesReader } from "../application/verified-owned-places.reader.js";

export class PrismaVerifiedOwnedPlacesReader implements VerifiedOwnedPlacesReader {
  constructor(private readonly db: PrismaClient) {}

  async listApprovedPitches(userId: string, after?: string) {
    const rows = await this.db.place.findMany({
      where: {
        moderationStatus: "APPROVED",
        archivedAt: null,
        ownerships: { some: { userId, revokedAt: null } },
        capabilities: { some: { kind: "PITCH", status: "APPROVED" } },
        ...(after ? { id: { gt: after } } : {}),
      },
      select: { id: true, name: true, address: true, phone: true, email: true, websiteUrl: true },
      orderBy: { id: "asc" },
      take: 26,
    });
    const places = rows.slice(0, 25);
    return { places, nextCursor: rows.length > 25 ? places[24]!.id : null };
  }
}
