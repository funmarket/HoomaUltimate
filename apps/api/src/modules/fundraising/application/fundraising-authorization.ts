import type { FundraiserAuthorityReader, FundraiserRecord } from "./fundraising.repository.js";

export async function canManageFundraiser(
  authority: FundraiserAuthorityReader,
  userId: string,
  fundraiser: FundraiserRecord,
): Promise<boolean> {
  if (fundraiser.publisherCommunityId) {
    const role = await authority.communityRole(fundraiser.publisherCommunityId, userId);
    return role === "FOUNDER" || role === "COACH";
  }
  if (fundraiser.publisherTeamId) {
    return (await authority.teamResponsibility(fundraiser.publisherTeamId, userId)) === "COACH";
  }
  if (fundraiser.publisherAthletesCommunityId) {
    const role = await authority.athletesRole(fundraiser.publisherAthletesCommunityId, userId);
    return role === "FOUNDER" || role === "MODERATOR";
  }
  return fundraiser.createdByUserId === userId;
}
