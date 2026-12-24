import type {
  PitchResourceScheduleEntry,
  PitchResourceScheduleSummary,
  PitchScheduleBlockCreateInput,
  PitchScheduleBlockSummary,
} from "@hooma/contracts/pitch";
import {
  PITCH_SLOT_RELEASED_TOPIC,
  pitchResourceScheduleReplaceSchema,
} from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import { pitchBookingFitsSchedule } from "@hooma/domain/pitch";
import {
  lockApprovedPitchForVerifiedOwner,
  lockPitchResourceForMutation,
} from "./pitch-resource-lock.persistence.js";
import type {
  PitchScheduleMutationOutcome,
  PitchScheduleRepository,
} from "../application/pitch-schedule.repository.js";

const scheduleSelect = Prisma.validator<Prisma.PitchResourceScheduleSelect>()({
  id: true,
  weekday: true,
  startMinute: true,
  endMinute: true,
  createdAt: true,
  updatedAt: true,
});
const blockSelect = Prisma.validator<Prisma.PitchScheduleBlockSelect>()({
  id: true,
  startsAt: true,
  endsAt: true,
  reason: true,
  note: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
});

type ScheduleRow = Prisma.PitchResourceScheduleGetPayload<{ select: typeof scheduleSelect }>;
type BlockRow = Prisma.PitchScheduleBlockGetPayload<{ select: typeof blockSelect }>;

const toScheduleSummary = (entry: ScheduleRow): PitchResourceScheduleSummary => ({
  id: entry.id,
  weekday: entry.weekday,
  startMinute: entry.startMinute,
  endMinute: entry.endMinute,
  createdAt: entry.createdAt.toISOString(),
  updatedAt: entry.updatedAt.toISOString(),
});

const toBlockSummary = (block: BlockRow): PitchScheduleBlockSummary => ({
  id: block.id,
  startsAt: block.startsAt.toISOString(),
  endsAt: block.endsAt.toISOString(),
  reason: block.reason,
  note: block.note,
  cancelledAt: block.cancelledAt?.toISOString() ?? null,
  createdAt: block.createdAt.toISOString(),
  updatedAt: block.updatedAt.toISOString(),
});

function resourceScope(placeId: string, resourceId: string) {
  return {
    id: resourceId,
    pitchCapability: {
      placeId,
      kind: "PITCH" as const,
      status: "APPROVED" as const,
      place: { moderationStatus: "APPROVED" as const, archivedAt: null },
    },
  };
}

export class PrismaPitchScheduleRepository implements PitchScheduleRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async listResourceSchedule(
    placeId: string,
    resourceId: string,
  ): Promise<readonly PitchResourceScheduleSummary[]> {
    const entries = await this.db.pitchResourceSchedule.findMany({
      where: { resourceId, resource: resourceScope(placeId, resourceId) },
      select: scheduleSelect,
      orderBy: [{ weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
    });
    return entries.map(toScheduleSummary);
  }

  async replaceResourceSchedule(
    userId: string,
    placeId: string,
    resourceId: string,
    entries: readonly PitchResourceScheduleEntry[],
  ): Promise<PitchScheduleMutationOutcome> {
    const validation = pitchResourceScheduleReplaceSchema.safeParse(entries);
    if (!validation.success) throw new Error("Pitch schedule repository received invalid windows");
    return this.db.$transaction(async (tx): Promise<PitchScheduleMutationOutcome> => {
      const authority = await lockApprovedPitchForVerifiedOwner(tx, placeId, userId);
      if (authority.kind !== "LOCKED") return authority;
      const resourceLock = await lockPitchResourceForMutation(
        tx,
        authority.pitchCapabilityId,
        resourceId,
      );
      if (resourceLock.kind !== "LOCKED") return resourceLock;

      const activeBookings = await tx.pitchBooking.findMany({
        where: { resourceId, status: "ACTIVE" },
        select: {
          startsAt: true,
          endsAt: true,
          durationMinutes: true,
          resource: {
            select: {
              slotDurationMinutes: true,
              pitchCapability: { select: { place: { select: { timezone: true } } } },
            },
          },
        },
      });
      if (
        activeBookings.some(
          (booking) =>
            !booking.resource.pitchCapability.place.timezone ||
            !pitchBookingFitsSchedule(
              validation.data,
              booking,
              booking.resource.pitchCapability.place.timezone,
              booking.resource.slotDurationMinutes,
            ),
        )
      ) {
        return { kind: "ACTIVE_BOOKING_CONFLICT" };
      }

      const before = await tx.pitchResourceSchedule.findMany({
        where: { resourceId },
        select: scheduleSelect,
        orderBy: [{ weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
      });
      await tx.pitchResourceSchedule.deleteMany({ where: { resourceId } });
      if (validation.data.length) {
        await tx.pitchResourceSchedule.createMany({
          data: validation.data.map((entry) => ({ ...entry, resourceId, updatedAt: new Date() })),
        });
      }
      const after = await tx.pitchResourceSchedule.findMany({
        where: { resourceId },
        select: scheduleSelect,
        orderBy: [{ weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_RESOURCE_SCHEDULE_REPLACED",
          entityType: "PitchResource",
          entityId: resourceId,
          metadata: {
            placeId,
            before: before.map(toScheduleSummary),
            after: after.map(toScheduleSummary),
          },
        },
        tx,
      );
      return { kind: "SAVED" };
    });
  }

  async listScheduleBlocks(
    placeId: string,
    resourceId: string,
  ): Promise<readonly PitchScheduleBlockSummary[]> {
    const blocks = await this.db.pitchScheduleBlock.findMany({
      where: { resourceId, resource: resourceScope(placeId, resourceId) },
      select: blockSelect,
      orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    return blocks.map(toBlockSummary);
  }

  async listActiveBlocks(
    placeId: string,
    resourceId: string,
    rangeStartsAt: Date,
    rangeEndsAt: Date,
  ): Promise<readonly PitchScheduleBlockSummary[]> {
    if (rangeEndsAt <= rangeStartsAt) return [];
    const blocks = await this.db.pitchScheduleBlock.findMany({
      where: {
        resourceId,
        cancelledAt: null,
        startsAt: { lt: rangeEndsAt },
        endsAt: { gt: rangeStartsAt },
        resource: {
          ...resourceScope(placeId, resourceId),
          archivedAt: null,
          pitchCapability: {
            ...resourceScope(placeId, resourceId).pitchCapability,
            status: "APPROVED",
          },
        },
      },
      select: blockSelect,
      orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    return blocks.map(toBlockSummary);
  }

  async createScheduleBlock(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchScheduleBlockCreateInput,
  ): Promise<PitchScheduleMutationOutcome> {
    if (Date.parse(input.endsAt) <= Date.parse(input.startsAt)) {
      throw new Error("Pitch schedule block must have a positive interval");
    }
    return this.db.$transaction(async (tx): Promise<PitchScheduleMutationOutcome> => {
      const authority = await lockApprovedPitchForVerifiedOwner(tx, placeId, userId);
      if (authority.kind !== "LOCKED") return authority;
      const resourceLock = await lockPitchResourceForMutation(
        tx,
        authority.pitchCapabilityId,
        resourceId,
      );
      if (resourceLock.kind !== "LOCKED") return resourceLock;
      const bookingConflict = await tx.pitchBooking.findFirst({
        where: {
          resourceId,
          status: "ACTIVE",
          startsAt: { lt: new Date(input.endsAt) },
          endsAt: { gt: new Date(input.startsAt) },
        },
        select: { id: true },
      });
      if (bookingConflict) return { kind: "ACTIVE_BOOKING_CONFLICT" };
      // A phone reservation or block cannot be recorded over time that is already held. The
      // resource lock above serialises concurrent writers, so exactly one overlapping block wins.
      const blockConflict = await tx.pitchScheduleBlock.findFirst({
        where: {
          resourceId,
          cancelledAt: null,
          startsAt: { lt: new Date(input.endsAt) },
          endsAt: { gt: new Date(input.startsAt) },
        },
        select: { id: true },
      });
      if (blockConflict) return { kind: "BLOCK_CONFLICT" };

      // Owner blocks and booking writes share this resource lock and reject the other's active interval.
      const block = await tx.pitchScheduleBlock.create({
        data: {
          resourceId,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt),
          reason: input.reason,
          ...(input.note !== undefined ? { note: input.note } : {}),
        },
        select: blockSelect,
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_SCHEDULE_BLOCK_CREATED",
          entityType: "PitchScheduleBlock",
          entityId: block.id,
          metadata: { placeId, resourceId, block: toBlockSummary(block) },
        },
        tx,
      );
      return { kind: "SAVED" };
    });
  }

  async cancelScheduleBlock(
    userId: string,
    placeId: string,
    resourceId: string,
    blockId: string,
  ): Promise<PitchScheduleMutationOutcome> {
    return this.db.$transaction(async (tx): Promise<PitchScheduleMutationOutcome> => {
      const authority = await lockApprovedPitchForVerifiedOwner(tx, placeId, userId);
      if (authority.kind !== "LOCKED") return authority;
      const resourceLock = await lockPitchResourceForMutation(
        tx,
        authority.pitchCapabilityId,
        resourceId,
      );
      if (resourceLock.kind !== "LOCKED") return resourceLock;

      const current = await tx.pitchScheduleBlock.findFirst({
        where: { id: blockId, resourceId },
        select: blockSelect,
      });
      if (!current) return { kind: "BLOCK_NOT_FOUND" };
      if (current.cancelledAt) return { kind: "BLOCK_CANCELLED" };
      const block = await tx.pitchScheduleBlock.update({
        where: { id: blockId },
        data: { cancelledAt: new Date() },
        select: blockSelect,
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_SCHEDULE_BLOCK_CANCELLED",
          entityType: "PitchScheduleBlock",
          entityId: block.id,
          metadata: {
            placeId,
            resourceId,
            before: toBlockSummary(current),
            after: toBlockSummary(block),
          },
        },
        tx,
      );
      await tx.outboxEvent.create({
        data: {
          topic: PITCH_SLOT_RELEASED_TOPIC,
          aggregateType: "PitchResource",
          aggregateId: resourceId,
          payload: {
            resourceId,
            placeId,
            startsAt: current.startsAt.toISOString(),
            endsAt: current.endsAt.toISOString(),
            availableAt: block.cancelledAt!.toISOString(),
          },
        },
      });
      return { kind: "SAVED" };
    });
  }
}
