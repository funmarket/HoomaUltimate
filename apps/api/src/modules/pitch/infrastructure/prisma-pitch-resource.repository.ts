import type {
  PitchResourceCreateInput,
  PitchResourceSummary,
  PitchResourceUpdateInput,
} from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import { lockActiveVerifiedPlaceOwner } from "../../places/boundary/pitch-owner-authority.persistence.js";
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
  sortOrder: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
});

type PitchResourceRow = Prisma.PitchResourceGetPayload<{ select: typeof pitchResourceSelect }>;

function toSummary(resource: PitchResourceRow): PitchResourceSummary {
  return {
    ...resource,
    archivedAt: resource.archivedAt?.toISOString() ?? null,
    createdAt: resource.createdAt.toISOString(),
    updatedAt: resource.updatedAt.toISOString(),
  };
}

async function lockApprovedPitchCapability(tx: Prisma.TransactionClient, placeId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id"
    FROM "PlaceCapability"
    WHERE "placeId" = ${placeId}
      AND "kind" = 'PITCH'
      AND "status" = 'APPROVED'
    FOR UPDATE
  `);
  return rows[0]?.id ?? null;
}

async function lockResource(
  tx: Prisma.TransactionClient,
  capabilityId: string,
  resourceId: string,
): Promise<boolean> {
  // This row is the shared lock for future schedule, archive, and booking mutations.
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id"
    FROM "PitchResource"
    WHERE "id" = ${resourceId}
      AND "pitchCapabilityId" = ${capabilityId}
    FOR UPDATE
  `);
  return rows.length > 0;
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
      if (!(await lockActiveVerifiedPlaceOwner(tx, placeId, userId))) {
        return { kind: "OWNER_REQUIRED" };
      }
      const pitchCapabilityId = await lockApprovedPitchCapability(tx, placeId);
      if (!pitchCapabilityId) return { kind: "APPROVED_PITCH_REQUIRED" };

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
      if (!(await lockActiveVerifiedPlaceOwner(tx, placeId, userId))) {
        return { kind: "OWNER_REQUIRED" };
      }
      const pitchCapabilityId = await lockApprovedPitchCapability(tx, placeId);
      if (!pitchCapabilityId) return { kind: "APPROVED_PITCH_REQUIRED" };
      if (!(await lockResource(tx, pitchCapabilityId, resourceId))) {
        return { kind: "RESOURCE_NOT_FOUND" };
      }
      const current = await tx.pitchResource.findUniqueOrThrow({
        where: { id: resourceId },
        select: pitchResourceSelect,
      });
      if (current.archivedAt) return { kind: "RESOURCE_ARCHIVED" };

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
      if (!(await lockActiveVerifiedPlaceOwner(tx, placeId, userId))) {
        return { kind: "OWNER_REQUIRED" };
      }
      const pitchCapabilityId = await lockApprovedPitchCapability(tx, placeId);
      if (!pitchCapabilityId) return { kind: "APPROVED_PITCH_REQUIRED" };
      if (!(await lockResource(tx, pitchCapabilityId, resourceId))) {
        return { kind: "RESOURCE_NOT_FOUND" };
      }
      const current = await tx.pitchResource.findUniqueOrThrow({
        where: { id: resourceId },
        select: pitchResourceSelect,
      });
      if (current.archivedAt) return { kind: "RESOURCE_ARCHIVED" };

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
