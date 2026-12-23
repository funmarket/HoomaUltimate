import type {
  FundraiserContributionMethod,
  FundraiserContributionCreateInput,
  FundraiserContributionStatus,
  FundraiserCategory,
  FundraiserCreateInput,
  FundraiserListQuery,
  FundraiserStatus,
  FundraiserUpdateInput,
} from "@hooma/contracts/fundraising";
import type { CashCurrency } from "@hooma/contracts/money";
import type { HelpAudienceScope } from "@hooma/contracts/help";

export interface FundraiserRecord {
  readonly id: string;
  readonly createdByUserId: string;
  readonly publisherCommunityId: string | null;
  readonly publisherTeamId: string | null;
  readonly publisherAthletesCommunityId: string | null;
  readonly publisherLabel: string | null;
  readonly audienceScope: HelpAudienceScope;
  readonly audienceCommunityId: string | null;
  readonly audienceAthletesCommunityId: string | null;
  readonly audienceLabel: string | null;
  readonly category: FundraiserCategory;
  readonly title: string;
  readonly summary: string;
  readonly description: string;
  readonly goalAmountMinor: number;
  readonly currency: CashCurrency;
  readonly status: FundraiserStatus;
  readonly deadline: Date | null;
  readonly cryptoDestination: {
    readonly network: string;
    readonly tokenCode: string;
    readonly address: string;
    readonly memo: string | null;
  } | null;
  readonly media: {
    readonly id: string;
    readonly objectKey: string;
    readonly contentType: string;
    readonly sizeBytes: number;
  } | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly raisedAmountMinor: number;
  readonly supporterCount: number;
}

export interface FundraiserContributionEventRecord {
  readonly id: string;
  readonly eventType: "CREATED" | "CONFIRMED" | "VOIDED";
  readonly fromStatus: FundraiserContributionStatus | null;
  readonly toStatus: FundraiserContributionStatus;
  readonly actorUserId: string;
  readonly reason: string | null;
  readonly createdAt: Date;
}

export interface FundraiserContributionRecord {
  readonly id: string;
  readonly fundraiserId: string;
  readonly supporterUserId: string;
  readonly amountMinor: number;
  readonly currency: CashCurrency;
  readonly method: FundraiserContributionMethod;
  readonly status: FundraiserContributionStatus;
  readonly visibility: "PUBLIC" | "ANONYMOUS";
  readonly idempotencyKey: string;
  readonly cryptoReference: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly confirmedAt: Date | null;
  readonly voidedAt: Date | null;
  readonly events?: readonly FundraiserContributionEventRecord[];
}

export interface FundraiserUpdateRecord {
  readonly id: string;
  readonly fundraiserId: string;
  readonly authorUserId: string;
  readonly title: string;
  readonly body: string;
  readonly createdAt: Date;
}

export interface FundraiserCoverRecord {
  readonly id: string;
  readonly fundraiserId: string;
  readonly objectKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface FundraiserVisibilityContext {
  readonly communityIds: readonly string[];
  readonly teamIds: readonly string[];
  readonly athletesCommunityIds: readonly string[];
}

export interface FundraiserAuthorityReader {
  memberContext(userId: string): Promise<FundraiserVisibilityContext>;
  communityRole(
    communityId: string,
    userId: string,
  ): Promise<"FOUNDER" | "COACH" | "MEMBER" | null>;
  teamResponsibility(teamId: string, userId: string): Promise<"COACH" | "ASSISTANT" | null>;
  athletesRole(
    athletesCommunityId: string,
    userId: string,
  ): Promise<"FOUNDER" | "MODERATOR" | "MEMBER" | null>;
}

export type FundraiserMutationResult =
  | { readonly kind: "UPDATED"; readonly fundraiser: FundraiserRecord }
  | { readonly kind: "NOT_FOUND" }
  | { readonly kind: "INVALID_STATUS" };

export type FundraiserContributionCreateResult =
  | { readonly kind: "CREATED"; readonly contribution: FundraiserContributionRecord }
  | { readonly kind: "EXISTING"; readonly contribution: FundraiserContributionRecord }
  | { readonly kind: "NOT_FOUND" }
  | { readonly kind: "NOT_OPEN" }
  | { readonly kind: "CRYPTO_UNAVAILABLE" };

export type FundraiserContributionTransitionResult =
  | { readonly kind: "UPDATED"; readonly contribution: FundraiserContributionRecord }
  | { readonly kind: "NOT_FOUND" }
  | { readonly kind: "INVALID_STATUS" };

export interface FundraiserPage {
  readonly items: readonly FundraiserRecord[];
  readonly nextCursor: string | null;
}

export interface FundraiserRepository {
  create(creatorUserId: string, input: FundraiserCreateInput): Promise<FundraiserRecord>;
  listPublic(input: FundraiserListQuery & { readonly discoveryAt?: Date }): Promise<FundraiserPage>;
  listVisibleToMember(
    userId: string,
    context: FundraiserVisibilityContext,
    input: FundraiserListQuery & { readonly discoveryAt?: Date },
  ): Promise<FundraiserPage>;
  getPublic(id: string): Promise<FundraiserRecord | null>;
  getVisibleToMember(
    userId: string,
    context: FundraiserVisibilityContext,
    id: string,
  ): Promise<FundraiserRecord | null>;
  getById(id: string): Promise<FundraiserRecord | null>;
  update(id: string, input: FundraiserUpdateInput, now: Date): Promise<FundraiserMutationResult>;
  changeStatus(id: string, status: FundraiserStatus, now: Date): Promise<FundraiserMutationResult>;
  createContribution(
    input: FundraiserContributionCreateInput & {
      fundraiserId: string;
      supporterUserId: string;
      currency: CashCurrency;
      now: Date;
    },
  ): Promise<FundraiserContributionCreateResult>;
  listContributions(fundraiserId: string): Promise<readonly FundraiserContributionRecord[]>;
  listConfirmedContributions(
    fundraiserId: string,
  ): Promise<readonly FundraiserContributionRecord[]>;
  listContributionsBySupporter(
    fundraiserId: string,
    supporterUserId: string,
  ): Promise<readonly FundraiserContributionRecord[]>;
  transitionContribution(
    id: string,
    actorUserId: string,
    toStatus: "CONFIRMED" | "VOIDED",
    reason: string,
    now: Date,
  ): Promise<FundraiserContributionTransitionResult>;
  createUpdate(
    fundraiserId: string,
    authorUserId: string,
    input: { title: string; body: string },
    now: Date,
  ): Promise<FundraiserUpdateRecord>;
  listUpdates(fundraiserId: string): Promise<readonly FundraiserUpdateRecord[]>;
  expireDue(now: Date): Promise<number>;
  reserveCoverUpload(
    mediaId: string,
    fundraiserId: string,
    objectKey: string,
    expiresAt: Date,
  ): Promise<"RESERVED" | "NOT_FOUND" | "UPLOAD_IN_PROGRESS">;
  finishCoverUpload(input: {
    readonly mediaId: string;
    readonly fundraiserId: string;
    readonly objectKey: string;
    readonly contentType: string;
    readonly sizeBytes: number;
    readonly now: Date;
  }): Promise<FundraiserCoverRecord>;
  removeCover(fundraiserId: string, now: Date): Promise<boolean>;
  getCover(fundraiserId: string): Promise<FundraiserCoverRecord | null>;
}
