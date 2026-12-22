import type { RideCommunityKind } from "@hooma/contracts/rides";
export interface RideCommunitySummary {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly kind?: "ATHLETES";
}

export interface RideCommunityMembershipReader {
  listActiveMembershipCommunities(userId: string): Promise<RideCommunitySummary[]>;
  listActiveMembershipAthletes?(userId: string): Promise<RideCommunitySummary[]>;
  isActiveMemberOfCommunity(
    userId: string,
    communityId: string,
    kind?: RideCommunityKind,
  ): Promise<boolean>;
}
