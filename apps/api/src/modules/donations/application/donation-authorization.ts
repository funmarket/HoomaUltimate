import type { DonationOfferRecord, DonationVisibilityReader } from "./donation.repository.js";

export async function canManageDonation(
  visibility: DonationVisibilityReader,
  userId: string,
  offer: DonationOfferRecord,
): Promise<boolean> {
  if (offer.publisherCommunityId) {
    const role = await visibility.communityRole(offer.publisherCommunityId, userId);
    return role === "FOUNDER" || role === "COACH";
  }
  if (offer.publisherTeamId) {
    return (await visibility.teamResponsibility(offer.publisherTeamId, userId)) === "COACH";
  }
  if (offer.publisherAthletesCommunityId) {
    const role = await visibility.athletesRole(offer.publisherAthletesCommunityId, userId);
    return role === "FOUNDER" || role === "MODERATOR";
  }
  return offer.createdByUserId === userId;
}
