import {
  TEAM_ACTIVITY_NOTIFICATION_TOPIC,
  type TeamActivityNotification,
} from "@hooma/contracts/notifications";
import type { Prisma } from "@hooma/database";

export async function enqueueTeamActivityNotice(
  tx: Prisma.TransactionClient,
  notice: Omit<TeamActivityNotification, "occurredAt">,
) {
  await tx.outboxEvent.create({
    data: {
      topic: TEAM_ACTIVITY_NOTIFICATION_TOPIC,
      aggregateType: "Team",
      aggregateId: notice.referenceId,
      payload: { ...notice, occurredAt: new Date().toISOString() },
    },
  });
}
