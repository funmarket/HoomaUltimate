import type {
  FundraiserCampaign,
  FundraiserContribution,
  FundraiserContributionCreateInput,
  FundraiserCreateInput,
  FundraiserDetail,
  FundraiserListQuery,
  FundraiserStatus,
  FundraiserUpdate,
  FundraiserUpdateCreateInput,
  FundraiserUpdateInput,
} from "@hooma/contracts/fundraising";
import type { UserPresentationReader } from "../../identity/application/user-presentation.reader.js";
import { canManageFundraiser } from "./fundraising-authorization.js";
import type {
  FundraiserAuthorityReader,
  FundraiserContributionRecord,
  FundraiserRecord,
  FundraiserRepository,
  FundraiserUpdateRecord,
} from "./fundraising.repository.js";
import { FundraisingError } from "../domain/fundraising-error.js";

type Presentation = Awaited<ReturnType<UserPresentationReader["findByUserIds"]>>[number];

export class FundraisingService {
  constructor(
    private readonly repository: FundraiserRepository,
    private readonly authority: FundraiserAuthorityReader,
    private readonly presentations: UserPresentationReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async listPublic(input: FundraiserListQuery & { readonly discoveryAt?: Date }) {
    const page = await this.repository.listPublic(input);
    const map = await this.presentationMap(page.items.map((item) => item.createdByUserId));
    return {
      items: page.items.map((item) => this.toCampaign(item, map.get(item.createdByUserId) ?? null)),
      nextCursor: page.nextCursor,
    };
  }

  async listForMember(
    userId: string,
    input: FundraiserListQuery & { readonly discoveryAt?: Date },
  ) {
    const context = await this.authority.memberContext(userId);
    const page = await this.repository.listVisibleToMember(userId, context, input);
    const map = await this.presentationMap(page.items.map((item) => item.createdByUserId));
    return {
      items: await Promise.all(
        page.items.map(async (item) =>
          this.toCampaign(
            item,
            map.get(item.createdByUserId) ?? null,
            await canManageFundraiser(this.authority, userId, item),
          ),
        ),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async getPublic(id: string): Promise<FundraiserDetail> {
    const campaign = await this.repository.getPublic(id);
    if (!campaign) this.notFound();
    return this.detail(campaign, null);
  }

  async getForMember(userId: string, id: string): Promise<FundraiserDetail> {
    const context = await this.authority.memberContext(userId);
    let campaign = await this.repository.getVisibleToMember(userId, context, id);
    if (!campaign) {
      const possibleManagerCampaign = await this.repository.getById(id);
      if (
        !possibleManagerCampaign ||
        !(await canManageFundraiser(this.authority, userId, possibleManagerCampaign))
      ) {
        this.notFound();
      }
      campaign = possibleManagerCampaign;
    }
    return this.detail(campaign, userId);
  }

  async listVisibleUpdates(userId: string, fundraiserId: string): Promise<FundraiserUpdate[]> {
    const campaign = await this.repository.getById(fundraiserId);
    if (!campaign) this.notFound();
    const context = await this.authority.memberContext(userId);
    const visible = await this.repository.getVisibleToMember(userId, context, fundraiserId);
    if (!visible && !(await canManageFundraiser(this.authority, userId, campaign))) this.notFound();
    return this.listUpdates(fundraiserId);
  }

  async create(userId: string, input: FundraiserCreateInput): Promise<FundraiserCampaign> {
    if (input.deadline && new Date(input.deadline) <= this.now()) {
      throw new FundraisingError(
        "FUNDRAISER_DEADLINE_INVALID",
        "The deadline must be in the future",
      );
    }
    await this.requirePublisherAuthority(userId, input);
    await this.requireAudienceMembership(userId, input.audience);
    const campaign = await this.repository.create(userId, input);
    const creator = (await this.presentations.findByUserIds([userId]))[0] ?? null;
    return this.toCampaign(campaign, creator, true);
  }

  async update(
    userId: string,
    id: string,
    input: FundraiserUpdateInput,
  ): Promise<FundraiserCampaign> {
    const campaign = await this.requireManager(userId, id);
    if (campaign.status !== "ACTIVE" && campaign.status !== "PAUSED") {
      throw new FundraisingError(
        "FUNDRAISER_INVALID_STATUS",
        "This Fundraiser can no longer be edited",
      );
    }
    if (input.deadline && new Date(input.deadline) <= this.now()) {
      throw new FundraisingError(
        "FUNDRAISER_DEADLINE_INVALID",
        "The deadline must be in the future",
      );
    }
    const result = await this.repository.update(id, input, this.now());
    if (result.kind !== "UPDATED") this.notFound();
    const creator =
      (await this.presentations.findByUserIds([result.fundraiser.createdByUserId]))[0] ?? null;
    return this.toCampaign(result.fundraiser, creator, true);
  }

  async changeStatus(
    userId: string,
    id: string,
    status: FundraiserStatus,
  ): Promise<FundraiserCampaign> {
    const campaign = await this.requireManager(userId, id);
    const allowed: Record<FundraiserStatus, readonly FundraiserStatus[]> = {
      ACTIVE: ["PAUSED", "COMPLETED", "CANCELLED"],
      PAUSED: ["ACTIVE", "COMPLETED", "CANCELLED"],
      COMPLETED: [],
      CANCELLED: [],
      EXPIRED: [],
    };
    if (!allowed[campaign.status].includes(status)) {
      throw new FundraisingError(
        "FUNDRAISER_INVALID_STATUS",
        "That campaign status change is not allowed",
      );
    }
    const result = await this.repository.changeStatus(id, status, this.now());
    if (result.kind !== "UPDATED") this.notFound();
    const creator =
      (await this.presentations.findByUserIds([result.fundraiser.createdByUserId]))[0] ?? null;
    return this.toCampaign(result.fundraiser, creator, true);
  }

  async createContribution(
    userId: string,
    fundraiserId: string,
    input: FundraiserContributionCreateInput,
  ): Promise<FundraiserContribution> {
    const context = await this.authority.memberContext(userId);
    const campaign = await this.repository.getVisibleToMember(userId, context, fundraiserId);
    if (!campaign) this.notFound();
    if (campaign.status !== "ACTIVE" || (campaign.deadline && campaign.deadline <= this.now())) {
      throw new FundraisingError(
        "FUNDRAISER_NOT_OPEN",
        "This campaign is not accepting contribution intents",
      );
    }
    if (input.method === "CRYPTO" && !campaign.cryptoDestination) {
      throw new FundraisingError(
        "FUNDRAISER_CRYPTO_UNAVAILABLE",
        "This campaign has no Crypto destination",
      );
    }
    const result = await this.repository.createContribution({
      ...input,
      fundraiserId,
      supporterUserId: userId,
      currency: campaign.currency,
      now: this.now(),
    });
    if (result.kind === "NOT_FOUND") this.notFound();
    if (result.kind === "NOT_OPEN") {
      throw new FundraisingError(
        "FUNDRAISER_NOT_OPEN",
        "This campaign is not accepting contribution intents",
      );
    }
    if (result.kind === "CRYPTO_UNAVAILABLE") {
      throw new FundraisingError(
        "FUNDRAISER_CRYPTO_UNAVAILABLE",
        "This campaign has no Crypto destination",
      );
    }
    const contribution = result.contribution;
    if (
      result.kind === "EXISTING" &&
      (contribution.amountMinor !== input.amountMinor ||
        contribution.method !== input.method ||
        contribution.visibility !== input.visibility ||
        contribution.cryptoReference !== (input.cryptoReference ?? null))
    ) {
      throw new FundraisingError(
        "FUNDRAISER_IDEMPOTENCY_CONFLICT",
        "This idempotency key was already used for a different contribution intent",
      );
    }
    return this.toContribution(contribution);
  }

  async listContributions(
    userId: string,
    fundraiserId: string,
  ): Promise<{ items: FundraiserContribution[] }> {
    await this.requireManager(userId, fundraiserId);
    const items = await this.repository.listContributions(fundraiserId);
    const people = await this.presentationMap(items.map((item) => item.supporterUserId));
    return {
      items: items.map((item) =>
        this.toContribution(
          item,
          item.visibility === "PUBLIC" ? (people.get(item.supporterUserId) ?? null) : null,
        ),
      ),
    };
  }

  async listMyContributions(
    userId: string,
    fundraiserId: string,
  ): Promise<{ items: FundraiserContribution[] }> {
    const context = await this.authority.memberContext(userId);
    let campaign = await this.repository.getVisibleToMember(userId, context, fundraiserId);
    if (!campaign) {
      const possibleManagerCampaign = await this.repository.getById(fundraiserId);
      if (
        !possibleManagerCampaign ||
        !(await canManageFundraiser(this.authority, userId, possibleManagerCampaign))
      ) {
        this.notFound();
      }
      campaign = possibleManagerCampaign;
    }
    const items = await this.repository.listContributionsBySupporter(fundraiserId, userId);
    return { items: items.map((item) => this.toContribution(item)) };
  }

  async confirmContribution(
    userId: string,
    fundraiserId: string,
    contributionId: string,
    reason: string,
  ) {
    return this.transitionContribution(userId, fundraiserId, contributionId, "CONFIRMED", reason);
  }

  async voidContribution(
    userId: string,
    fundraiserId: string,
    contributionId: string,
    reason: string,
  ) {
    return this.transitionContribution(userId, fundraiserId, contributionId, "VOIDED", reason);
  }

  async createUpdate(
    userId: string,
    fundraiserId: string,
    input: FundraiserUpdateCreateInput,
  ): Promise<FundraiserUpdate> {
    await this.requireManager(userId, fundraiserId);
    const record = await this.repository.createUpdate(fundraiserId, userId, input, this.now());
    const author = (await this.presentations.findByUserIds([userId]))[0] ?? null;
    return this.toUpdate(record, author);
  }

  async listUpdates(fundraiserId: string): Promise<FundraiserUpdate[]> {
    const items = await this.repository.listUpdates(fundraiserId);
    const people = await this.presentationMap(items.map((item) => item.authorUserId));
    return items.map((item) => this.toUpdate(item, people.get(item.authorUserId) ?? null));
  }

  expireDue() {
    return this.repository.expireDue(this.now());
  }

  private async detail(
    campaign: FundraiserRecord,
    viewerId: string | null,
  ): Promise<FundraiserDetail> {
    const [creator, contributors, updates, manager] = await Promise.all([
      this.presentations.findByUserIds([campaign.createdByUserId]),
      this.repository.listConfirmedContributions(campaign.id),
      this.repository.listUpdates(campaign.id),
      viewerId ? canManageFundraiser(this.authority, viewerId, campaign) : Promise.resolve(false),
    ]);
    const userIds = [
      ...contributors
        .filter((item) => item.visibility === "PUBLIC")
        .map((item) => item.supporterUserId),
      ...updates.map((item) => item.authorUserId),
    ];
    const people = await this.presentationMap(userIds);
    return {
      campaign: this.toCampaign(campaign, creator[0] ?? null, manager),
      supporters: contributors.map((item) => {
        const presentation = item.visibility === "PUBLIC" ? people.get(item.supporterUserId) : null;
        return {
          displayName: presentation?.displayName ?? "Anonymous supporter",
          username: presentation?.username ?? null,
          photoUrl: presentation?.photoUrl ?? null,
          amountMinor: item.amountMinor,
          currency: item.currency,
          method: item.method,
          confirmedAt: (item.confirmedAt ?? item.updatedAt).toISOString(),
        };
      }),
      updates: updates.map((item) => this.toUpdate(item, people.get(item.authorUserId) ?? null)),
    };
  }

  private toCampaign(
    item: FundraiserRecord,
    organizer: Presentation | null,
    viewerCanManage = false,
  ): FundraiserCampaign {
    return {
      id: item.id,
      publisherCommunityId: item.publisherCommunityId,
      publisherTeamId: item.publisherTeamId,
      publisherAthletesCommunityId: item.publisherAthletesCommunityId,
      audienceScope: item.audienceScope,
      audienceCommunityId: item.audienceCommunityId,
      audienceAthletesCommunityId: item.audienceAthletesCommunityId,
      category: item.category,
      title: item.title,
      summary: item.summary,
      description: item.description,
      goalAmountMinor: item.goalAmountMinor,
      raisedAmountMinor: item.raisedAmountMinor,
      currency: item.currency,
      status: item.status,
      publisherLabel: item.publisherLabel,
      audienceLabel: item.audienceLabel,
      viewerCanManage,
      deadline: item.deadline?.toISOString() ?? null,
      cryptoDestination: item.cryptoDestination,
      cover: item.media
        ? {
            id: item.media.id,
            contentType: item.media.contentType,
            sizeBytes: item.media.sizeBytes,
          }
        : null,
      organizer: organizer
        ? {
            displayName: organizer.displayName,
            username: organizer.username,
            photoUrl: organizer.photoUrl,
          }
        : null,
      supporterCount: item.supporterCount,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  private toContribution(
    item: FundraiserContributionRecord,
    supporter?: Presentation | null,
  ): FundraiserContribution {
    return {
      id: item.id,
      fundraiserId: item.fundraiserId,
      amountMinor: item.amountMinor,
      currency: item.currency,
      method: item.method,
      status: item.status,
      visibility: item.visibility,
      cryptoReference: item.cryptoReference,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
      confirmedAt: item.confirmedAt?.toISOString() ?? null,
      voidedAt: item.voidedAt?.toISOString() ?? null,
      ...(supporter
        ? {
            supporter: {
              displayName: supporter.displayName,
              username: supporter.username,
              photoUrl: supporter.photoUrl,
            },
          }
        : {}),
      ...(item.events
        ? {
            events: item.events.map((event) => ({
              id: event.id,
              eventType: event.eventType,
              fromStatus: event.fromStatus,
              toStatus: event.toStatus,
              actorUserId: event.actorUserId,
              reason: event.reason,
              createdAt: event.createdAt.toISOString(),
            })),
          }
        : {}),
    };
  }

  private toUpdate(item: FundraiserUpdateRecord, author: Presentation | null): FundraiserUpdate {
    return {
      id: item.id,
      fundraiserId: item.fundraiserId,
      authorUserId: item.authorUserId,
      title: item.title,
      body: item.body,
      createdAt: item.createdAt.toISOString(),
      ...(author
        ? {
            author: {
              displayName: author.displayName,
              username: author.username,
              photoUrl: author.photoUrl,
            },
          }
        : {}),
    };
  }

  private async transitionContribution(
    userId: string,
    fundraiserId: string,
    contributionId: string,
    status: "CONFIRMED" | "VOIDED",
    reason: string,
  ) {
    await this.requireManager(userId, fundraiserId);
    const contributions = await this.repository.listContributions(fundraiserId);
    if (!contributions.some((item) => item.id === contributionId)) this.notFound();
    const result = await this.repository.transitionContribution(
      contributionId,
      userId,
      status,
      reason,
      this.now(),
    );
    if (result.kind === "NOT_FOUND") this.notFound();
    if (result.kind === "INVALID_STATUS") {
      throw new FundraisingError(
        "FUNDRAISER_CONTRIBUTION_INVALID_STATUS",
        "That contribution cannot be changed from its current status",
      );
    }
    return this.toContribution(result.contribution);
  }

  private async requireManager(userId: string, fundraiserId: string): Promise<FundraiserRecord> {
    const item = await this.repository.getById(fundraiserId);
    if (!item) this.notFound();
    if (!(await canManageFundraiser(this.authority, userId, item))) {
      throw new FundraisingError("FUNDRAISER_FORBIDDEN", "You cannot manage this Fundraiser");
    }
    return item;
  }

  private async requirePublisherAuthority(
    userId: string,
    input: FundraiserCreateInput,
  ): Promise<void> {
    const publisher = input.publisher;
    if (publisher.publisherCommunityId) {
      const role = await this.authority.communityRole(publisher.publisherCommunityId, userId);
      if (role !== "FOUNDER" && role !== "COACH") {
        throw new FundraisingError(
          "FUNDRAISER_PUBLISHER_FORBIDDEN",
          "You cannot publish for this Community",
        );
      }
    }
    if (
      publisher.publisherTeamId &&
      (await this.authority.teamResponsibility(publisher.publisherTeamId, userId)) !== "COACH"
    ) {
      throw new FundraisingError(
        "FUNDRAISER_PUBLISHER_FORBIDDEN",
        "You cannot publish for this Team",
      );
    }
    if (publisher.publisherAthletesCommunityId) {
      const role = await this.authority.athletesRole(
        publisher.publisherAthletesCommunityId,
        userId,
      );
      if (role !== "FOUNDER" && role !== "MODERATOR") {
        throw new FundraisingError(
          "FUNDRAISER_PUBLISHER_FORBIDDEN",
          "You cannot publish for this Athletes community",
        );
      }
    }
  }

  private async requireAudienceMembership(
    userId: string,
    audience: FundraiserCreateInput["audience"],
  ): Promise<void> {
    if (audience.scope === "PUBLIC") return;
    const context = await this.authority.memberContext(userId);
    const member =
      audience.scope === "HOOMA_COMMUNITY"
        ? context.communityIds.includes(audience.communityId)
        : context.athletesCommunityIds.includes(audience.athletesCommunityId);
    if (!member) {
      throw new FundraisingError(
        "FUNDRAISER_AUDIENCE_FORBIDDEN",
        "Join this audience before publishing a Fundraiser there",
      );
    }
  }

  private async presentationMap(userIds: readonly string[]) {
    const unique = [...new Set(userIds)];
    const rows = unique.length ? await this.presentations.findByUserIds(unique) : [];
    return new Map(rows.map((row) => [row.userId, row]));
  }

  private notFound(): never {
    throw new FundraisingError("FUNDRAISER_NOT_FOUND", "Fundraiser not found");
  }
}
