import type { PrismaClient } from "@hooma/database";
import type {
  RideCommunityInteractionRecord,
  RideCommunityInteractionRepository,
} from "../application/ride-community-interaction.repository.js";
import { communityRequestAudienceWhere } from "./ride-community-audience.js";

export class PrismaRideCommunityInteractionRepository implements RideCommunityInteractionRepository {
  constructor(private readonly db: PrismaClient) {}

  async getActiveCommunityRequest(input: {
    readonly viewerUserId: string;
    readonly communityId: string;
    readonly requestId: string;
  }): Promise<RideCommunityInteractionRecord | null> {
    const row = await this.db.rideRequest.findFirst({
      where: communityRequestAudienceWhere({
        viewerUserId: input.viewerUserId,
        communityId: input.communityId,
        rideRequestId: input.requestId,
      }),
      select: { requesterUserId: true },
    });

    return row ? { requesterUserId: row.requesterUserId } : null;
  }
}
