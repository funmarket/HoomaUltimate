import { createHash } from "node:crypto";
import type {
  PitchRateRule,
  PitchResourcePricingSummary,
  PitchResourcePricingUpdateInput,
} from "@hooma/contracts/pitch";
import { isCashCurrency } from "@hooma/contracts/money";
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

import { updateLockedPitchResource } from "./prisma-pitch-resource.repository.js";

const ruleSelect = Prisma.validator<Prisma.PitchRateRuleSelect>()({
  id: true,
  weekday: true,
  startMinute: true,
  endMinute: true,
  priceMinor: true,
});

const pricingSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
  slotDurationMinutes: true,
  baseRateMinor: true,
  currency: true,
  rateRules: {
    select: ruleSelect,
    orderBy: [{ weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
  },
});

type PricingRow = Prisma.PitchResourceGetPayload<{ select: typeof pricingSelect }>;

function ruleValues(rules: readonly PitchRateRule[]) {
  return rules
    .map(
      ({ weekday, startMinute, endMinute, priceMinor }) =>
        [weekday, startMinute, endMinute, priceMinor] as const,
    )
    .sort(([a, startA], [b, startB]) => a.localeCompare(b) || startA - startB);
}

function auditPricing(row: PricingRow) {
  return { baseRateMinor: row.baseRateMinor, currency: row.currency, rateRules: row.rateRules };
}

function toPricing(row: PricingRow): PitchResourcePricingSummary {
  const { slotDurationMinutes, baseRateMinor, currency, rateRules } = row;
  const revision = createHash("sha256")
    .update(
      JSON.stringify([
        slotDurationMinutes,
        baseRateMinor,
        currency,
        rateRules.map(({ id }) => id),
        ruleValues(rateRules),
      ]),
    )
    .digest("hex");
  return {
    slotDurationMinutes,
    baseRateMinor,
    currency: isCashCurrency(currency) ? currency : null,
    rules: rateRules,
    revision,
  };
}

export class PrismaPitchRateRepository implements PitchRateRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async getPricing(
    placeId: string,
    resourceId: string,
  ): Promise<PitchResourcePricingSummary | null> {
    const resource = await this.db.$transaction(
      (tx) =>
        tx.pitchResource.findFirst({
          where: {
            id: resourceId,
            pitchCapability: {
              placeId,
              kind: "PITCH",
              status: "APPROVED",
              place: { moderationStatus: "APPROVED", archivedAt: null },
            },
          },
          select: pricingSelect,
        }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return resource ? toPricing(resource) : null;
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
        select: pricingSelect,
      });
      const current = toPricing(before);
      const durationChanges =
        input.slotDurationMinutes !== undefined &&
        input.slotDurationMinutes !== before.slotDurationMinutes;
      const ratesChange =
        input.baseRateMinor !== before.baseRateMinor ||
        input.currency !== before.currency ||
        JSON.stringify(ruleValues(input.rules)) !== JSON.stringify(ruleValues(before.rateRules));
      // An identical retry after a lost response returns the committed values without another audit.
      if (!durationChanges && !ratesChange) return { kind: "SAVED", pricing: current };
      if (input.expectedRevision !== undefined && input.expectedRevision !== current.revision) {
        return { kind: "STALE_CONFIGURATION" };
      }
      if (durationChanges) {
        const result = await updateLockedPitchResource(
          tx,
          this.auditWriter,
          userId,
          placeId,
          resourceId,
          {
            slotDurationMinutes: input.slotDurationMinutes,
          },
        );
        if (result.kind !== "SAVED") return result;
      }
      if (ratesChange) {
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
      }
      const after = await tx.pitchResource.findUniqueOrThrow({
        where: { id: resourceId },
        select: pricingSelect,
      });
      if (ratesChange) {
        await this.auditWriter.writeInTransaction(
          {
            actorUserId: userId,
            action: "PITCH_RESOURCE_PRICING_UPDATED",
            entityType: "PitchResource",
            entityId: resourceId,
            metadata: { placeId, before: auditPricing(before), after: auditPricing(after) },
          },
          tx,
        );
      }
      return { kind: "SAVED", pricing: toPricing(after) };
    });
  }
}
