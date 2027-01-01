/** A pack buys a fixed set of sessions, not consecutive occupancy of a court. */
export type VenueCreditPlan = {
  kind: "CLASS_PACK" | "GYM_ACCESS";
  limit: number | null;
  accessFrom?: string;
  accessUntil?: string;
};

export interface VenueCreditSummary extends VenueCreditPlan {
  used: number;
  remaining: number | null;
}

export function venueClassPack(
  listing: { kind: string; attributes: Record<string, unknown> },
  option: { unit: string; durationMinutes: number },
) {
  if (listing.kind !== "CLASS" || option.unit !== "SESSION") return null;
  const size = listing.attributes["bundle-size"];
  if (typeof size !== "string") return null;
  const match = /^(5|10) (hours|classes)$/.exec(size);
  if (!match || (match[2] === "hours" && option.durationMinutes !== 60)) return null;
  const count = Number(match[1]);
  const discount = Number(listing.attributes["bundle-discount"] ?? 0);
  if (!Number.isInteger(discount) || discount < 0 || discount > 100) return null;
  return { count, discount };
}

export function venueGymAccess(unit: string) {
  return ["DAY_PASS", "VISIT_PACK", "MEMBERSHIP"].includes(unit);
}

export function venueCreditSummary(plan: VenueCreditPlan, used: number): VenueCreditSummary {
  return { ...plan, used, remaining: plan.limit === null ? null : Math.max(0, plan.limit - used) };
}
