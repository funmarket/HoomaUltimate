import type {
  DonationClaim,
  DonationClaimCreateInput,
  DonationClaimList,
  DonationListQuery,
  DonationOffer,
  DonationOfferCreateInput,
  DonationOfferList,
  DonationPickup,
} from "@hooma/contracts/donations";
import type { AthletesSport } from "@hooma/contracts/athletes";
import type { HelpTaxonomySelectionReader } from "../../help-taxonomy/application/help-taxonomy.repository.js";
import type {
  UserPresentationReader,
  UserPresentationSummary,
} from "../../identity/application/user-presentation.reader.js";
import { DonationError } from "../domain/donation-error.js";
import { canManageDonation } from "./donation-authorization.js";
import type {
  DonationClaimRecord,
  DonationOfferRecord,
  DonationRepository,
  DonationVisibilityReader,
} from "./donation.repository.js";

const sportLabels: Record<AthletesSport, string> = {
  CYCLING: "Cycling",
  RUNNING: "Running",
  SWIMMING: "Swimming",
  FOOTBALL: "Football",
  BASKETBALL: "Basketball",
  TENNIS: "Tennis",
  PADEL: "Padel",
  BADMINTON: "Badminton",
  HANDBALL: "Handball",
  GYM_FITNESS: "Gym & Fitness",
  BOXING: "Boxing",
  MMA: "MMA",
  DANCE: "Dance",
  ESPORTS: "Esports",
  OTHER: "Other",
};

function presentation(value: UserPresentationSummary | null | undefined) {
  return value
    ? { displayName: value.displayName, username: value.username, photoUrl: value.photoUrl }
    : null;
}

function serializeOffer(
  record: DonationOfferRecord,
  donor?: UserPresentationSummary | null,
): DonationOffer {
  const { fullAddress, taxonomySubcategory, taxonomyNeed, images, ...publicFields } = record;
  void fullAddress;
  return {
    ...publicFields,
    donor: presentation(donor),
    images: images.map((image) => ({
      id: image.id,
      sortOrder: image.sortOrder,
      source: image.source,
      contentType: image.contentType,
      sizeBytes: image.sizeBytes,
      updatedAt: image.updatedAt.toISOString(),
    })),
    taxonomy:
      taxonomySubcategory && taxonomyNeed
        ? {
            donationType: record.donationType,
            sport: record.sport,
            sportLabel: record.sport ? sportLabels[record.sport] : null,
            subcategory: taxonomySubcategory,
            need: taxonomyNeed,
          }
        : null,
    expiresAt: record.expiresAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function serializeClaim(
  record: DonationClaimRecord,
  claimant?: UserPresentationSummary | null,
): DonationClaim {
  return {
    ...record,
    ...(claimant ? { claimant: presentation(claimant)! } : {}),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    acceptedAt: record.acceptedAt?.toISOString() ?? null,
    declinedAt: record.declinedAt?.toISOString() ?? null,
    withdrawnAt: record.withdrawnAt?.toISOString() ?? null,
    fulfilledAt: record.fulfilledAt?.toISOString() ?? null,
  };
}

export class DonationService {
  constructor(
    private readonly repository: DonationRepository,
    private readonly visibility: DonationVisibilityReader,
    private readonly taxonomy?: HelpTaxonomySelectionReader,
    private readonly userPresentations?: UserPresentationReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async presentations(userIds: readonly string[]) {
    if (!this.userPresentations || userIds.length === 0)
      return new Map<string, UserPresentationSummary>();
    const rows = await this.userPresentations.findByUserIds([...new Set(userIds)]);
    return new Map(rows.map((row) => [row.userId, row]));
  }

  private async offer(record: DonationOfferRecord): Promise<DonationOffer> {
    const map = await this.presentations([record.createdByUserId]);
    return serializeOffer(record, map.get(record.createdByUserId));
  }

  private async page(page: {
    items: readonly DonationOfferRecord[];
    nextCursor: string | null;
  }): Promise<DonationOfferList> {
    const map = await this.presentations(page.items.map((row) => row.createdByUserId));
    return {
      items: page.items.map((row) => serializeOffer(row, map.get(row.createdByUserId))),
      nextCursor: page.nextCursor,
    };
  }

  private async manager(userId: string, offerId: string): Promise<DonationOfferRecord> {
    const offer = await this.repository.getById(offerId);
    if (!offer || !(await canManageDonation(this.visibility, userId, offer))) {
      throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    }
    return offer;
  }

  private async visibleOrManaged(
    userId: string,
    offerId: string,
  ): Promise<DonationOfferRecord | null> {
    const context = await this.memberContext(userId);
    const visible = await this.repository.getVisibleToMember(userId, context, offerId);
    if (visible) return visible;
    const candidate = await this.repository.getById(offerId);
    return candidate && (await canManageDonation(this.visibility, userId, candidate))
      ? candidate
      : null;
  }

  private async memberContext(userId: string) {
    const context = await this.visibility.memberContext(userId);
    return context;
  }

  async create(userId: string, input: DonationOfferCreateInput): Promise<DonationOffer> {
    await this.requirePublisherAuthority(userId, input);
    await this.requireAudienceMembership(userId, input);
    if (input.expiresAt && new Date(input.expiresAt) <= this.now()) {
      throw new DonationError("DONATION_EXPIRY_INVALID", "Donation expiry must be in the future");
    }
    const selection = await this.taxonomy?.findActiveSelection({
      requestType: input.donationType,
      sport: input.sport ?? null,
      subcategoryId: input.subcategoryId,
      needId: input.needId,
      surface: "DONATIONS",
    });
    if (!selection || selection.need.kind !== "PRODUCT") {
      throw new DonationError(
        "DONATION_TAXONOMY_INVALID",
        "Donations require an active physical-product taxonomy entry",
      );
    }
    return this.offer(await this.repository.create(userId, input));
  }

  async listPublic(input: DonationListQuery): Promise<DonationOfferList> {
    return this.page(await this.repository.listPublic(input));
  }
  async listDiscoverable(now: Date, limit: number, userId?: string): Promise<DonationOfferList> {
    const member = userId ? { userId, context: await this.memberContext(userId) } : undefined;
    return this.page(await this.repository.listDiscoverable(now, limit, member));
  }
  async getPublic(id: string): Promise<DonationOffer> {
    const row = await this.repository.getPublic(id);
    if (!row) throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    return this.offer(row);
  }
  async listForMember(userId: string, input: DonationListQuery): Promise<DonationOfferList> {
    return this.page(
      await this.repository.listVisibleToMember(userId, await this.memberContext(userId), input),
    );
  }
  async getForMember(userId: string, id: string): Promise<DonationOffer> {
    const row = await this.visibleOrManaged(userId, id);
    if (!row) throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    return this.offer(row);
  }

  async createClaim(
    userId: string,
    offerId: string,
    input: DonationClaimCreateInput,
  ): Promise<DonationClaim> {
    const offer = await this.visibleOrManaged(userId, offerId);
    if (
      !offer ||
      offer.createdByUserId === userId ||
      (await canManageDonation(this.visibility, userId, offer))
    ) {
      throw new DonationError(
        "DONATION_SELF_CLAIM_FORBIDDEN",
        "Donation managers cannot claim their own offer",
      );
    }
    const result = await this.repository.createClaim({
      donationOfferId: offerId,
      claimantUserId: userId,
      ...input,
      now: this.now(),
    });
    if (result.kind === "CLAIM_ALREADY_EXISTS")
      throw new DonationError(
        "DONATION_CLAIM_ALREADY_EXISTS",
        "You already have a claim for this Donation",
      );
    if (result.kind !== "UPDATED")
      throw new DonationError("DONATION_NOT_CLAIMABLE", "Donation is not accepting claims");
    return serializeClaim(result.claim);
  }

  async listClaims(userId: string, offerId: string): Promise<DonationClaimList> {
    const offer = await this.visibleOrManaged(userId, offerId);
    if (!offer) throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    const manager = await canManageDonation(this.visibility, userId, offer);
    const records = manager
      ? await this.repository.listClaims(offerId)
      : [await this.repository.getClaimByClaimant(offerId, userId)].filter(
          (x): x is DonationClaimRecord => x !== null,
        );
    const users = await this.presentations(records.map((x) => x.claimantUserId));
    return { items: records.map((row) => serializeClaim(row, users.get(row.claimantUserId))) };
  }

  async acceptClaim(userId: string, offerId: string, claimId: string): Promise<DonationClaim> {
    await this.manager(userId, offerId);
    const result = await this.repository.acceptClaim(offerId, claimId, this.now());
    if (result.kind === "INSUFFICIENT_STOCK")
      throw new DonationError(
        "DONATION_INSUFFICIENT_STOCK",
        "Not enough unreserved quantity remains",
      );
    return this.claimMutation(result, "DONATION_CLAIM_NOT_PENDING");
  }
  async declineClaim(userId: string, offerId: string, claimId: string): Promise<DonationClaim> {
    await this.manager(userId, offerId);
    return this.claimMutation(
      await this.repository.declineClaim(offerId, claimId, this.now()),
      "DONATION_CLAIM_NOT_PENDING",
    );
  }
  async withdrawClaim(userId: string, offerId: string, claimId: string): Promise<DonationClaim> {
    const row = await this.repository.getClaimById(offerId, claimId);
    if (!row || row.claimantUserId !== userId)
      throw new DonationError("DONATION_NOT_FOUND", "Donation claim not found");
    return this.claimMutation(
      await this.repository.withdrawClaim(offerId, claimId, this.now()),
      "DONATION_CLAIM_NOT_PENDING",
    );
  }
  async fulfillClaim(userId: string, offerId: string, claimId: string): Promise<DonationClaim> {
    await this.manager(userId, offerId);
    return this.claimMutation(
      await this.repository.fulfillClaim(offerId, claimId, this.now()),
      "DONATION_CLAIM_NOT_ACCEPTED",
    );
  }
  private claimMutation(
    result: Awaited<ReturnType<DonationRepository["acceptClaim"]>>,
    fallback: string,
  ): DonationClaim {
    if (result.kind !== "UPDATED")
      throw new DonationError(
        result.kind === "NOT_FOUND" ? "DONATION_NOT_FOUND" : fallback,
        "Donation claim cannot be changed in its current state",
      );
    return serializeClaim(result.claim);
  }

  async cancel(userId: string, offerId: string): Promise<DonationOffer> {
    await this.manager(userId, offerId);
    const row = await this.repository.cancel(offerId, this.now());
    if (!row) throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    return this.offer(row);
  }
  async pickupAddress(userId: string, offerId: string): Promise<DonationPickup> {
    const offer = await this.repository.getById(offerId);
    if (!offer) throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    if (await canManageDonation(this.visibility, userId, offer))
      return { fullAddress: offer.fullAddress };
    const claim = await this.repository.getClaimByClaimant(offerId, userId);
    if (!claim || !["ACCEPTED", "FULFILLED"].includes(claim.status))
      throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    return { fullAddress: offer.fullAddress };
  }

  async expireDue(): Promise<number> {
    return this.repository.expireDue(this.now());
  }

  private async requirePublisherAuthority(userId: string, input: DonationOfferCreateInput) {
    if (input.publisher.publisherCommunityId) {
      const role = await this.visibility.communityRole(
        input.publisher.publisherCommunityId,
        userId,
      );
      if (role !== "FOUNDER" && role !== "COACH")
        throw new DonationError(
          "DONATION_PUBLISHER_FORBIDDEN",
          "You cannot publish for this community",
        );
    }
    if (
      input.publisher.publisherTeamId &&
      (await this.visibility.teamResponsibility(input.publisher.publisherTeamId, userId)) !==
        "COACH"
    ) {
      throw new DonationError("DONATION_PUBLISHER_FORBIDDEN", "You cannot publish for this team");
    }
    if (input.publisher.publisherAthletesCommunityId) {
      const role = await this.visibility.athletesRole(
        input.publisher.publisherAthletesCommunityId,
        userId,
      );
      if (role !== "FOUNDER" && role !== "MODERATOR")
        throw new DonationError(
          "DONATION_PUBLISHER_FORBIDDEN",
          "You cannot publish for this Athletes community",
        );
    }
  }
  private async requireAudienceMembership(userId: string, input: DonationOfferCreateInput) {
    if (
      input.audience.scope === "HOOMA_COMMUNITY" &&
      !(await this.visibility.isCommunityMember(input.audience.communityId, userId))
    ) {
      throw new DonationError(
        "DONATION_AUDIENCE_FORBIDDEN",
        "You must be a member of the selected community",
      );
    }
    if (
      input.audience.scope === "ATHLETES_COMMUNITY" &&
      !(await this.visibility.isAthletesMember(input.audience.athletesCommunityId, userId))
    ) {
      throw new DonationError(
        "DONATION_AUDIENCE_FORBIDDEN",
        "You must be a member of the selected Athletes community",
      );
    }
  }
}
