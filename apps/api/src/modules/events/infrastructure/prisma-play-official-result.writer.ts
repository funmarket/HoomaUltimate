import type { Prisma } from "@hooma/database";
import { EventError } from "../domain/event-error.js";

interface PlayOfficialResultInput {
  eventId: string;
  reportId: string;
  homeScore: number;
  awayScore: number;
  officialUserId: string;
  facts: Prisma.InputJsonArray;
}

/** Called inside the Event → Board transaction that confirms the report. */
export async function adoptPlayOfficialResult(
  tx: Prisma.TransactionClient,
  input: PlayOfficialResultInput,
): Promise<void> {
  const { eventId, reportId, officialUserId, ...result } = input;
  const report = await tx.officiatingReport.findFirst({
    where: {
      id: reportId,
      status: "SUBMITTED",
      officiatingMatch: {
        playEventId: eventId,
        phase: "FULL_TIME",
        reviewDeadlineAt: { not: null },
        playEvent: { status: "PUBLISHED" },
        assignments: { some: { status: "ACTIVE", officialUserId } },
      },
    },
    select: { id: true },
  });
  if (!report) throw new EventError("EVENT_NOT_COMPLETABLE", "Play report is not ready to seal");

  await tx.playOfficialResult.create({ data: { eventId, reportId, ...result } });
  await tx.event.update({ where: { id: eventId }, data: { status: "COMPLETED" } });
  await tx.eventPlayerInvite.updateMany({
    where: { eventId, status: "PENDING" },
    data: { status: "CANCELLED", respondedAt: new Date() },
  });
}
