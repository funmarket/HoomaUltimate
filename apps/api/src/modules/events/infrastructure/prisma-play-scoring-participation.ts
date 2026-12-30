import { FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import type { PrismaClient } from "@hooma/database";

/** Play-owned organizer and recorded attendance inputs, grouped for all requested Player Cards. */
export async function readPlayScoringParticipationBatch(
  db: PrismaClient,
  userIds: readonly string[],
) {
  const totals = new Map(userIds.map((id) => [id, { organized: 0, attended: 0, noShows: 0 }]));
  if (!userIds.length) return totals;
  const completed = await db.event.findMany({
    where: { createdByUserId: { in: [...userIds] }, type: "PLAY", status: "COMPLETED" },
    select: {
      id: true,
      createdByUserId: true,
      playDetails: { select: { format: true } },
      _count: { select: { rsvps: { where: { status: "ATTENDED" } } } },
      rsvps: {
        where: { status: "ATTENDED", userId: { in: [...userIds] } },
        select: { userId: true },
      },
    },
  });
  const successful = new Map<string, string[]>();
  for (const event of completed) {
    const organizerAttended = event.rsvps.some(({ userId }) => userId === event.createdByUserId);
    if (
      !event.playDetails ||
      event._count.rsvps - Number(organizerAttended) <
        FOOTBALL_FORMAT_PLAYER_COUNTS[event.playDetails.format] * 2 - 1
    )
      continue;
    const owner = event.createdByUserId;
    const ids = successful.get(owner) ?? [];
    ids.push(event.id);
    successful.set(owner, ids);
    const row = totals.get(owner)!;
    row.organized++;
    row.attended++;
  }
  const attendance = await db.eventRsvp.groupBy({
    by: ["userId", "status"],
    where: {
      userId: { in: [...userIds] },
      event: { type: "PLAY" },
      NOT: [...successful.entries()].map(([userId, eventIds]) => ({
        userId,
        eventId: { in: eventIds },
      })),
      status: { in: ["ATTENDED", "NO_SHOW"] },
    },
    _count: { _all: true },
  });
  for (const entry of attendance) {
    const row = totals.get(entry.userId)!;
    if (entry.status === "ATTENDED") row.attended += entry._count._all;
    if (entry.status === "NO_SHOW") row.noShows += entry._count._all;
  }
  return totals;
}
