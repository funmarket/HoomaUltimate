import type { RideRequestAudienceScope } from "@hooma/contracts/rides";
import type { Prisma } from "@hooma/database";
import type { RideRequestAudienceRecord } from "../application/ride-request.repository.js";
import { RideError } from "../../shared/domain/ride-error.js";
import {
  activeMembershipCommunities,
  requireSelectedCommunities,
} from "../../shared/infrastructure/ride-community-audience.js";

type ResolvedRideRequestAudience = {
  readonly scope: RideRequestAudienceScope;
  readonly invitedDriverUserId: string | null;
  readonly communityIds: readonly string[];
  readonly athletesCommunityIds: readonly string[];
};

export async function resolveAudienceForWrite(
  tx: Prisma.TransactionClient,
  requesterUserId: string,
  command: RideRequestAudienceRecord | undefined,
): Promise<ResolvedRideRequestAudience> {
  const audience = command ?? { scope: "GLOBAL" as const };
  if (audience.scope !== "COMMUNITY")
    return {
      scope: audience.scope,
      invitedDriverUserId: audience.scope === "DRIVER" ? audience.driverUserId : null,
      communityIds: [],
      athletesCommunityIds: [],
    };

  if (audience.selection === "SELECTED") {
    return {
      scope: "COMMUNITY",
      invitedDriverUserId: null,
      ...(await requireSelectedCommunities(tx, requesterUserId, audience)),
    };
  }
  const memberships = await activeMembershipCommunities(tx, requesterUserId);
  if (audience.selection === "ALL_CURRENT") {
    if (memberships.length === 0) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY",
        "Join or create a HOOMA before sharing this Ride request with your HOOMAs",
      );
    }
    return {
      scope: "COMMUNITY",
      invitedDriverUserId: null,
      communityIds: memberships.map((membership) => membership.id),
      athletesCommunityIds: [],
    };
  }

  const selected = memberships.find((membership) => membership.id === audience.communityId);
  if (!selected) {
    throw new RideError(
      "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
      "Selected HOOMA is not available for this Ride request",
    );
  }
  return {
    scope: "COMMUNITY",
    invitedDriverUserId: null,
    communityIds: [selected.id],
    athletesCommunityIds: [],
  };
}
