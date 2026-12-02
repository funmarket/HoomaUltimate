import type {
  PitchResourcePricingSummary,
  PitchResourcePricingUpdateInput,
} from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import {
  lockApprovedPitchForVerifiedOwner,
  lockPitchResourceForMutation,
} from "./pitch-resource-lock.persistence.js";
import type {
  PitchRateMutationOutcome,
  PitchRateRepository,
} from "../application/pitch-rate.repository.js";

const ruleSelect = Prisma.validator<Prisma.PitchRateRuleSelect>()({
  id: true,
  weekday: true,
  startMinute: true,
  endMinute: true,
  priceMinor: true,
});

export class PrismaPitchRateRepository implements PitchRateRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async getPricing(
    placeId: string,
    resourceId: string,
  ): Promise<PitchResourcePricingSummary | null> {
    const resource = await this.db.pitchResource.findFirst({
      where: {
        id: resourceId,
        pitchCapability: {
          placeId,
          kind: "PITCH",
          status: "APPROVED",
          place: { moderationStatus: "APPROVED", archivedAt: null },
        },
      },
      select: {
        baseRateMinor: true,
        currency: true,
        rateRules: {
          select: ruleSelect,
          orderBy: [{ weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
        },
      },
    });
    if (!resource) return null;
    const currency =
      resource.currency === "TND" || resource.currency === "EUR" || resource.currency === "USD"
        ? resource.currency
        : null;
    return {
      baseRateMinor: resource.baseRateMinor,
      currency,
      rules: resource.rateRules,
    };
  }

  async replacePricing(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchResourcePricingUpdateInput,
  ): Promise<PitchRateMutationOutcome> {
    return this.db.$transaction(async (tx): Promise<PitchRateMutationOutcome> => {
      const authority = await lockApprovedPitchForVerifiedOwner(tx, placeId, userId);
      if (authority.kind !== "LOCKED") return authority;
      const resourceLock = await lockPitchResourceForMutation(
        tx,
        authority.pitchCapabilityId,
        resourceId,
      );
      if (resourceLock.kind !== "LOCKED") return resourceLock;

      const before = await tx.pitchResource.findUniqueOrThrow({
        where: { id: resourceId },
        select: {
          baseRateMinor: true,
          currency: true,
          rateRules: {
            select: ruleSelect,
            orderBy: [{ weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
          },
        },
      });
      await tx.pitchResource.update({
        where: { id: resourceId },
        data: { baseRateMinor: input.baseRateMinor, currency: input.currency },
      });
      await tx.pitchRateRule.deleteMany({ where: { resourceId } });
      if (input.rules.length) {
        await tx.pitchRateRule.createMany({
          data: input.rules.map((rule) => ({ ...rule, resourceId, updatedAt: new Date() })),
        });
      }
      const after = await tx.pitchResource.findUniqueOrThrow({
        where: { id: resourceId },
        select: {
          baseRateMinor: true,
          currency: true,
          rateRules: {
            select: ruleSelect,
            orderBy: [{ weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
          },
        },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_RESOURCE_PRICING_UPDATED",
          entityType: "PitchResource",
          entityId: resourceId,
          metadata: { placeId, before, after },
        },
        tx,
      );
      return { kind: "SAVED" };
    });
  }
}
