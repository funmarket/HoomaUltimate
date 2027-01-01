import type { PitchShareTargetMembership } from "../modules/pitch/application/pitch-share-target.repository.js";
import {
  attemptGroupMembership,
  createGroupShareMembership,
  type GroupShareMembershipDependencies,
} from "./group-share-membership.js";

/** Pitch adds its own pin/promote capabilities to the shared group membership reader. */
export function createPitchShareTargetMembership(
  deps: GroupShareMembershipDependencies,
): PitchShareTargetMembership {
  return {
    ...createGroupShareMembership(deps),
    canPromote(userId, athletesId) {
      return attemptGroupMembership(() => deps.athletes.requireFounderContent(userId, athletesId));
    },
    async canPin(userId, targetType, targetId) {
      return targetType === "TEAM" && (await deps.teams.canManageTeamEvents(targetId, userId));
    },
  };
}
