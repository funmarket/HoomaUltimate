import type { TeamCapabilityInput } from "@hooma/contracts";

export type TeamResponsibility = "COACH" | "ASSISTANT";
export type TeamCapability = TeamCapabilityInput;

export function directResponsibilityHasCapability(
  role: TeamResponsibility | null,
  grants: readonly TeamCapability[],
  capability: TeamCapability,
): boolean {
  if (role === "COACH") return true;
  return role === "ASSISTANT" && grants.includes(capability);
}
