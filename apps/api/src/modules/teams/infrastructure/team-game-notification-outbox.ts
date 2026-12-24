import {
  TEAM_GAME_NOTIFICATION_TOPIC,
  type TeamGameNotification,
} from "@hooma/contracts/notifications";
import type { Prisma } from "@hooma/database";

/** Written in the same transaction as the Teams change, so the notice and the change commit together. */
export async function enqueueTeamGameNotice(
  tx: Prisma.TransactionClient,
  notice: Omit<TeamGameNotification, "occurredAt">,
) {
  await tx.outboxEvent.create({
    data: {
      topic: TEAM_GAME_NOTIFICATION_TOPIC,
      aggregateType: "TeamGame",
      aggregateId: notice.gameId,
      payload: { ...notice, occurredAt: new Date().toISOString() },
    },
  });
}
