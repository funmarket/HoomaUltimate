/** Read-only Athletes membership facts Ride needs to target and authorize Athletes audiences. */
export interface RideAthletesCommunitySummary {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface RideAthletesMembershipReader {
  /** Active memberships in non-archived Athletes communities, oldest first. */
  listActiveMembershipAthletesCommunities(userId: string): Promise<RideAthletesCommunitySummary[]>;
  isActiveMemberOfAthletesCommunity(userId: string, athletesCommunityId: string): Promise<boolean>;
}
