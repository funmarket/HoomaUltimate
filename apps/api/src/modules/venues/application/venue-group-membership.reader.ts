import type { VenueOpenMatchGroupQuery } from "@hooma/contracts/venues";
import { VenueError } from "../domain/venue-error.js";

export interface VenueGroupMembershipReader {
  isMember(
    userId: string,
    targetType: VenueOpenMatchGroupQuery["targetType"],
    targetId: string,
  ): Promise<boolean>;
}
export async function requireVenueGroupMember(
  membership: VenueGroupMembershipReader | undefined,
  userId: string,
  target: VenueOpenMatchGroupQuery,
) {
  if (!membership || !(await membership.isMember(userId, target.targetType, target.targetId)))
    throw new VenueError(
      403,
      "VENUE_SHARE_MEMBER_REQUIRED",
      "Current community membership is required",
    );
}
