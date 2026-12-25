import type { RideRequestCreateInput } from "@hooma/contracts/rides";
import type { Prisma } from "@hooma/database";
import { RideError } from "../../shared/domain/ride-error.js";
import {
  activeMembershipCommunities,
  requireSelectedCommunities,
} from "../../shared/infrastructure/ride-community-audience.js";

type ResolvedRideRequestAudience = {
  readonly scope: "GLOBAL" | "COMMUNITY";
  readonly communityIds: readonly string[];
  readonly athletesCommunityIds: readonly string[];
};

export async function resolveAudienceForWrite(
  tx: Prisma.TransactionClient,
  requesterUserId: string,
  command: RideRequestCreateInput["audience"],
): Promise<ResolvedRideRequestAudience> {
  const audience = command ?? { scope: "GLOBAL" as const };
  if (audience.scope === "GLOBAL")
    return { scope: "GLOBAL", communityIds: [], athletesCommunityIds: [] };

  if (audience.selection === "SELECTED") {
    return {
      scope: "COMMUNITY",
      ...(await requireSelectedCommunities(tx, requesterUserId, audience)),
    };
  }
  const memberships = await activeMembershipCommunities(tx, requesterUserId);
  if (audience.selection === "ALL_CURRENT") {
    if (memberships.length === 0) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY",
        "Join or create a HOOMA to share this Ride request with a community",
      );
    }
    return {
      scope: "COMMUNITY",
      communityIds: memberships.map((membership) => membership.id),
      athletesCommunityIds: [],
    };
  }

  const selected = memberships.find((membership) => membership.id === audience.communityId);
  if (!selected) {
    throw new RideError(
      "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
      "Community target is not available for this Ride request",
    );
  }
  return { scope: "COMMUNITY", communityIds: [selected.id], athletesCommunityIds: [] };
}
