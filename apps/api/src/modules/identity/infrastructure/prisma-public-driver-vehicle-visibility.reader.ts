import type { PrismaClient } from "@hooma/database";
import type { PublicDriverVehicleVisibilityReader } from "../application/public-driver-vehicle-visibility.reader.js";

export class PrismaPublicDriverVehicleVisibilityReader implements PublicDriverVehicleVisibilityReader {
  constructor(private readonly db: PrismaClient) {}

  async forUsername(username: string) {
    const row = await this.db.userPresentation.findUnique({
      where: { username: username.trim().toLowerCase() },
      select: {
        userId: true,
        showDriverStatusOnPublicProfile: true,
        showDriverVehicleOnPublicProfile: true,
      },
    });
    return row
      ? {
          userId: row.userId,
          showStatus: row.showDriverStatusOnPublicProfile,
          showVehicle: row.showDriverVehicleOnPublicProfile,
        }
      : null;
  }
}
