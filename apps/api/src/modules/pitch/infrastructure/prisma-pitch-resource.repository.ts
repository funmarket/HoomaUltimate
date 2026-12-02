import type {
  PitchResourceCreateInput,
  PitchRentalCurrency,
  PitchResourceSummary,
  PitchResourceUpdateInput,
} from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import { pitchBookingFitsSchedule } from "../application/pitch-rental-quote.policy.js";
import {
  lockApprovedPitchForVerifiedOwner,
  lockPitchResourceForMutation,
} from "./pitch-resource-lock.persistence.js";
import type {
  PitchResourceMutationOutcome,
  PitchResourceRepository,
} from "../application/pitch-resource.repository.js";

const pitchResourceSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
  id: true,
  name: true,
  format: true,
  surfaceType: true,
  environment: true,
  floodlit: true,
  slotDurationMinutes: true,
  baseRateMinor: true,
  currency: true,
  sortOrder: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
});

type PitchResourceRow = Prisma.PitchResourceGetPayload<{ select: typeof pitchResourceSelect }>;

function toSummary(resource: PitchResourceRow): PitchResourceSummary {
  return {
    ...resource,
    currency:
      resource.currency === "TND" || resource.currency === "EUR" || resource.currency === "USD"
        ? (resource.currency as PitchRentalCurrency)
        : null,
    archivedAt: resource.archivedAt?.toISOString() ?? null,
    createdAt: resource.createdAt.toISOString(),
    updatedAt: resource.updatedAt.toISOString(),
  };
}

export class PrismaPitchResourceRepository implements PitchResourceRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async listForPlace(placeId: string): Promise<readonly PitchResourceSummary[]> {
    const resources = await this.db.pitchResource.findMany({
      where: {
        pitchCapability: {
          placeId,
          kind: "PITCH",
          status: "APPROVED",
          place: { moderationStatus: "APPROVED", archivedAt: null },
        },
      },
      select: pitchResourceSelect,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    return resources.map(toSummary);
  }

  async listActiveForPlace(placeId: string): Promise<readonly PitchResourceSummary[]> {
    const resources = await this.db.pitchResource.findMany({
      where: {
        archivedAt: null,
        pitchCapability: {
          placeId,
          kind: "PITCH",
          status: "APPROVED",
          place: { moderationStatus: "APPROVED", archivedAt: null },
        },
      },
      select: pitchResourceSelect,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    return resources.map(toSummary);
  }

  async create(
    userId: string,
    placeId: string,
    input: PitchResourceCreateInput,
  ): Promise<PitchResourceMutationOutcome> {
    return this.db.$transaction(async (tx): Promise<PitchResourceMutationOutcome> => {
      const authority = await lockApprovedPitchForVerifiedOwner(tx, placeId, userId);
      if (authority.kind !== "LOCKED") return authority;
      const { pitchCapabilityId } = authority;

      const maxSortOrder = await tx.pitchResource.aggregate({
        where: { pitchCapabilityId },
        _max: { sortOrder: true },
      });
      const resource = await tx.pitchResource.create({
        data: {
          pitchCapabilityId,
          ...input,
          sortOrder: (maxSortOrder._max.sortOrder ?? -1) + 1,
        },
        select: pitchResourceSelect,
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_RESOURCE_CREATED",
          entityType: "PitchResource",
          entityId: resource.id,
          metadata: { placeId, resource: toSummary(resource) },
        },
        tx,
      );
      return { kind: "SAVED", resource: toSummary(resource) };
    });
  }

  async update(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchResourceUpdateInput,
  ): Promise<PitchResourceMutationOutcome> {
    return this.db.$transaction(async (tx): Promise<PitchResourceMutationOutcome> => {
      const authority = await lockApprovedPitchForVerifiedOwner(tx, placeId, userId);
      if (authority.kind !== "LOCKED") return authority;
      const { pitchCapabilityId } = authority;
      const lock = await lockPitchResourceForMutation(tx, pitchCapabilityId, resourceId);
      if (lock.kind !== "LOCKED") return lock;
      const current = await tx.pitchResource.findUniqueOrThrow({
        where: { id: resourceId },
        select: pitchResourceSelect,
      });
      if (input.slotDurationMinutes !== undefined) {
        const scheduleState = await tx.pitchResource.findUniqueOrThrow({
          where: { id: resourceId },
          select: {
            schedules: { select: { weekday: true, startMinute: true, endMinute: true } },
            pitchCapability: { select: { place: { select: { timezone: true } } } },
          },
        });
        const activeBookings = await tx.pitchBooking.findMany({
          where: { resourceId, status: "ACTIVE" },
          select: { startsAt: true, endsAt: true, durationMinutes: true },
        });
        const timeZone = scheduleState.pitchCapability.place.timezone;
        if (
          !timeZone ||
          activeBookings.some(
            (booking) =>
              !pitchBookingFitsSchedule(
                scheduleState.schedules,
                booking,
                timeZone,
                input.slotDurationMinutes!,
              ),
          )
        ) {
          return { kind: "ACTIVE_BOOKING_CONFLICT" };
        }
      }
      const data: Prisma.PitchResourceUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.format !== undefined) data.format = input.format;
      if (input.surfaceType !== undefined) data.surfaceType = input.surfaceType;
      if (input.environment !== undefined) data.environment = input.environment;
      if (input.floodlit !== undefined) data.floodlit = input.floodlit;
      if (input.slotDurationMinutes !== undefined) {
        data.slotDurationMinutes = input.slotDurationMinutes;
      }
      if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
      const resource = await tx.pitchResource.update({
        where: { id: resourceId },
        data,
        select: pitchResourceSelect,
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_RESOURCE_UPDATED",
          entityType: "PitchResource",
          entityId: resource.id,
          metadata: { placeId, before: toSummary(current), after: toSummary(resource) },
        },
        tx,
      );
      return { kind: "SAVED", resource: toSummary(resource) };
    });
  }

  async archive(
    userId: string,
    placeId: string,
    resourceId: string,
  ): Promise<PitchResourceMutationOutcome> {
    return this.db.$transaction(async (tx): Promise<PitchResourceMutationOutcome> => {
      const authority = await lockApprovedPitchForVerifiedOwner(tx, placeId, userId);
      if (authority.kind !== "LOCKED") return authority;
      const { pitchCapabilityId } = authority;
      const lock = await lockPitchResourceForMutation(tx, pitchCapabilityId, resourceId);
      if (lock.kind !== "LOCKED") return lock;
      const activeBooking = await tx.pitchBooking.findFirst({
        where: { resourceId, status: "ACTIVE" },
        select: { id: true },
      });
      if (activeBooking) return { kind: "ACTIVE_BOOKING_CONFLICT" };
      const current = await tx.pitchResource.findUniqueOrThrow({
        where: { id: resourceId },
        select: pitchResourceSelect,
      });
      const resource = await tx.pitchResource.update({
        where: { id: resourceId },
        data: { archivedAt: new Date() },
        select: pitchResourceSelect,
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_RESOURCE_ARCHIVED",
          entityType: "PitchResource",
          entityId: resource.id,
          metadata: { placeId, before: toSummary(current), after: toSummary(resource) },
        },
        tx,
      );
      return { kind: "SAVED", resource: toSummary(resource) };
    });
  }
}
