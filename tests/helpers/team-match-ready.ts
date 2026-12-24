import { FOOTBALL_FORMAT_PLAYER_COUNTS, type FootballFormatInput } from "@hooma/contracts";
import type { PrismaClient } from "@hooma/database";

/**
 * Makes a Team Challenge-ready for tests: enough active TeamPlayers and a published,
 * active lineup whose starters exactly fill the format. Creates its own users.
 */
export async function makeTeamMatchReady(
  db: PrismaClient,
  teamId: string,
  createdByUserId: string,
  format: FootballFormatInput = "FIVE_V_FIVE",
): Promise<string[]> {
  const starters = FOOTBALL_FORMAT_PLAYER_COUNTS[format];
  const playerIds: string[] = [];
  for (let index = 0; index < Math.max(starters, 5); index += 1) {
    const user = await db.user.create({ data: {} });
    const player = await db.teamPlayer.create({ data: { teamId, userId: user.id } });
    playerIds.push(player.id);
  }
  await db.teamLineup.create({
    data: {
      teamId,
      createdByUserId,
      name: `Ready ${format}`,
      formation: "ready",
      matchFormat: format,
      published: true,
      isCurrent: true,
      slots: {
        create: playerIds.slice(0, starters).map((teamPlayerId, sortOrder) => ({
          teamPlayerId,
          position: `P${sortOrder}`,
          sortOrder,
          isStarter: true,
        })),
      },
    },
  });
  return playerIds;
}
