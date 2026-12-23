import type { DonationClaimStatus, DonationOfferStatus } from "@hooma/contracts/donations";
import type { HelpAudienceScope } from "@hooma/contracts/help";
import type { HelpRequestType, HelpTaxonomyNeedKind } from "@hooma/contracts/help-taxonomy";
import type { AthletesSport } from "@hooma/contracts/athletes";
import type { DonationListQuery, DonationOfferCreateInput } from "@hooma/contracts/donations";

export interface DonationImageRecord {
  readonly id: string;
  readonly donationOfferId: string;
  readonly sortOrder: number;
  readonly source: "UPLOAD" | "EXTERNAL_URL";
  readonly objectKey: string | null;
  readonly externalUrl: string | null;
  readonly contentType: "image/jpeg" | "image/png" | "image/webp" | null;
  readonly sizeBytes: number | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface DonationOfferRecord {
  readonly id: string;
  readonly createdByUserId: string;
  readonly publisherCommunityId: string | null;
  readonly publisherTeamId: string | null;
  readonly publisherAthletesCommunityId: string | null;
  readonly audienceScope: HelpAudienceScope;
  readonly audienceCommunityId: string | null;
  readonly audienceAthletesCommunityId: string | null;
  readonly donationType: HelpRequestType;
  readonly sport: AthletesSport | null;
  readonly subcategoryId: string;
  readonly needId: string;
  readonly taxonomySubcategory: {
    readonly id: string;
    readonly slug: string;
    readonly label: string;
  } | null;
  readonly taxonomyNeed: {
    readonly id: string;
    readonly slug: string;
    readonly label: string;
    readonly kind: HelpTaxonomyNeedKind;
  } | null;
  readonly title: string;
  readonly description: string;
  readonly quantityOffered: number;
  readonly availableQuantity: number;
  readonly sizeLabel: string | null;
  readonly condition: "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";
  readonly placeId: string | null;
  readonly city: string | null;
  readonly houma: string | null;
  readonly fullAddress: string | null;
  readonly locationNote: string | null;
  readonly images: readonly DonationImageRecord[];
  readonly expiresAt: Date | null;
  readonly status: DonationOfferStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface DonationClaimRecord {
  readonly id: string;
  readonly donationOfferId: string;
  readonly claimantUserId: string;
  readonly quantity: number;
  readonly message: string;
  readonly status: DonationClaimStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly acceptedAt: Date | null;
  readonly declinedAt: Date | null;
  readonly withdrawnAt: Date | null;
  readonly fulfilledAt: Date | null;
}

export interface DonationOfferPage {
  readonly items: readonly DonationOfferRecord[];
  readonly nextCursor: string | null;
}

export interface DonationVisibilityContext {
  readonly communityIds: readonly string[];
  readonly teamIds: readonly string[];
  readonly athletesCommunityIds: readonly string[];
}

export interface DonationRepository {
  create(createdByUserId: string, input: DonationOfferCreateInput): Promise<DonationOfferRecord>;
  listPublic(input: DonationListQuery): Promise<DonationOfferPage>;
  listDiscoverable(
    now: Date,
    limit: number,
    member?: { readonly userId: string; readonly context: DonationVisibilityContext },
  ): Promise<DonationOfferPage>;
  listVisibleToMember(
    userId: string,
    context: DonationVisibilityContext,
    input: DonationListQuery,
  ): Promise<DonationOfferPage>;
  getPublic(id: string): Promise<DonationOfferRecord | null>;
  getVisibleToMember(
    userId: string,
    context: DonationVisibilityContext,
    id: string,
  ): Promise<DonationOfferRecord | null>;
  getById(id: string): Promise<DonationOfferRecord | null>;
  createClaim(input: {
    readonly donationOfferId: string;
    readonly claimantUserId: string;
    readonly quantity: number;
    readonly message: string;
    readonly now: Date;
  }): Promise<DonationClaimMutationResult>;
  listClaims(donationOfferId: string): Promise<readonly DonationClaimRecord[]>;
  getClaimByClaimant(
    donationOfferId: string,
    claimantUserId: string,
  ): Promise<DonationClaimRecord | null>;
  getClaimById(donationOfferId: string, claimId: string): Promise<DonationClaimRecord | null>;
  acceptClaim(
    donationOfferId: string,
    claimId: string,
    now: Date,
  ): Promise<DonationClaimMutationResult>;
  declineClaim(
    donationOfferId: string,
    claimId: string,
    now: Date,
  ): Promise<DonationClaimMutationResult>;
  withdrawClaim(
    donationOfferId: string,
    claimId: string,
    now: Date,
  ): Promise<DonationClaimMutationResult>;
  fulfillClaim(
    donationOfferId: string,
    claimId: string,
    now: Date,
  ): Promise<DonationClaimMutationResult>;
  cancel(donationOfferId: string, now: Date): Promise<DonationOfferRecord | null>;
  pickupAddress(donationOfferId: string): Promise<string | null>;
  expireDue(now: Date): Promise<number>;
}

export type DonationClaimMutationResult =
  | { readonly kind: "UPDATED"; readonly claim: DonationClaimRecord }
  | { readonly kind: "INSUFFICIENT_STOCK" }
  | { readonly kind: "OFFER_NOT_CLAIMABLE" }
  | { readonly kind: "CLAIM_NOT_PENDING" }
  | { readonly kind: "CLAIM_NOT_ACCEPTED" }
  | { readonly kind: "CLAIM_ALREADY_EXISTS" }
  | { readonly kind: "NOT_FOUND" };

export interface DonationVisibilityReader {
  memberContext(userId: string): Promise<DonationVisibilityContext>;
  communityRole(
    communityId: string,
    userId: string,
  ): Promise<"FOUNDER" | "COACH" | "MEMBER" | null>;
  teamResponsibility(teamId: string, userId: string): Promise<"COACH" | "ASSISTANT" | null>;
  athletesRole(
    athletesCommunityId: string,
    userId: string,
  ): Promise<"FOUNDER" | "MODERATOR" | "MEMBER" | null>;
  isCommunityMember(communityId: string, userId: string): Promise<boolean>;
  isAthletesMember(athletesCommunityId: string, userId: string): Promise<boolean>;
}
