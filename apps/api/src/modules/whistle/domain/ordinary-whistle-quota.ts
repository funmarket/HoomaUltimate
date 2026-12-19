import type { WhistleContextType } from "../application/whistle.repository.js";

export type WhistleQuotaScope = "GROUP" | "PRIVATE";

export function ordinaryWhistleScope(context: WhistleContextType): WhistleQuotaScope {
  // Ride coordination keeps its existing allowance. Match Whistle never uses this quota.
  return context === "TEAM" ||
    context === "COMMUNITY" ||
    context === "EVENT" ||
    context === "ATHLETES"
    ? "GROUP"
    : "PRIVATE";
}

export function scopedWhistleUsage(
  quota: {
    used: number;
    groupUsed?: number;
    privateUsed?: number;
    scopeResetsAt?: Date | null;
    resetsAt: Date;
  },
  scope: WhistleQuotaScope,
): number {
  const group = quota.groupUsed ?? 0;
  const direct = quota.privateUsed ?? 0;
  // Old writers retain the aggregate. An old reset invalidates the attribution window;
  // same-window unclassified sends count conservatively against both pools until reset.
  if (quota.scopeResetsAt?.getTime() !== quota.resetsAt.getTime() || group + direct > quota.used)
    return quota.used;
  return quota.used - (scope === "GROUP" ? direct : group);
}
