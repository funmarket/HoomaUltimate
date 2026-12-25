import type { MeResponse } from "@hooma/contracts";
import type { RideRequestAudienceCommand, RideRequestForOwner } from "@hooma/contracts/rides";
import { rideCommunityTargets } from "../RideCommunityChoices";

export type RideRequestAudienceChoice = "GLOBAL" | "ONE" | "SELECTED" | "ALL_CURRENT" | "SAVED";
export type WritableRideRequestAudienceChoice = Exclude<RideRequestAudienceChoice, "SAVED">;
export type HoomaMembership = MeResponse["communities"][number];

export function buildRideRequestAudience(
  choice: WritableRideRequestAudienceChoice,
  selectedCommunityId: string,
  selectedCommunityIds: string[],
): RideRequestAudienceCommand {
  if (choice === "ONE") {
    return { scope: "COMMUNITY", selection: "ONE", communityId: selectedCommunityId };
  }
  if (choice === "SELECTED") {
    return {
      scope: "COMMUNITY",
      selection: "SELECTED",
      ...rideCommunityTargets(selectedCommunityIds),
    };
  }
  if (choice === "ALL_CURRENT") {
    return { scope: "COMMUNITY", selection: "ALL_CURRENT" };
  }
  return { scope: "GLOBAL" };
}

export function writableAudienceChoice(
  choice: RideRequestAudienceChoice,
): WritableRideRequestAudienceChoice {
  if (choice === "SAVED") {
    throw new Error("Choose a new Ride request audience before replacing the saved audience");
  }
  return choice;
}

export function savedAudienceLabel(request: RideRequestForOwner, everyone: string): string {
  if (request.audience.scope === "GLOBAL") return everyone;
  if (request.audience.scope === "DRIVER")
    return request.audience.driver?.displayName ?? "One driver";
  return request.audience.communities.map((community) => community.name).join(", ");
}
