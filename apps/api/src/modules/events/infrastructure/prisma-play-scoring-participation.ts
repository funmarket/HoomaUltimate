import { FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import type { PrismaClient } from "@hooma/database";

/** Play-owned organizer and recorded attendance inputs for the private score. */
export async function readPlayScoringParticipation(db: PrismaClient, userId: string) {
  const completed = await db.event.findMany({
    where: { createdByUserId: userId, type: "PLAY", status: "COMPLETED" },
    select: {
      id: true,
      playDetails: { select: { format: true } },
      _count: { select: { rsvps: { where: { status: "ATTENDED", userId: { not: userId } } } } },
    },
  });
  const successful = completed.flatMap(({ id, playDetails, _count }) =>
    playDetails && _count.rsvps >= FOOTBALL_FORMAT_PLAYER_COUNTS[playDetails.format] * 2 - 1
      ? [id]
      : [],
  );
  const attendance = await db.eventRsvp.groupBy({
    by: ["status"],
    where: {
      userId,
      event: { type: "PLAY" },
      eventId: { notIn: successful },
      status: { in: ["ATTENDED", "NO_SHOW"] },
    },
    _count: { _all: true },
  });
  return {
    organized: successful.length,
    attended:
      successful.length +
      (attendance.find(({ status }) => status === "ATTENDED")?._count._all ?? 0),
    noShows: attendance.find(({ status }) => status === "NO_SHOW")?._count._all ?? 0,
  };
}
