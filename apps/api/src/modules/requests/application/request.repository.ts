import type {
  HelpRequestCreateInput,
  HelpRequestListQuery,
  HelpRequestResponseStatus,
  HelpRequestStatus,
  RequestConditionPreference,
} from "@hooma/contracts/requests";
import type { HelpAudienceScope, HelpCategory, HelpItemKind } from "@hooma/contracts/help";
import type { HelpRequestType, HelpTaxonomyNeedKind } from "@hooma/contracts/help-taxonomy";
import type { AthletesSport } from "@hooma/contracts/athletes";

export interface HelpRequestRecord {
  readonly id: string;
  readonly createdByUserId: string;
  readonly publisherCommunityId: string | null;
  readonly publisherTeamId: string | null;
  readonly publisherAthletesCommunityId: string | null;
  readonly audienceScope: HelpAudienceScope;
  readonly audienceCommunityId: string | null;
  readonly audienceAthletesCommunityId: string | null;
  readonly category: HelpCategory;
  readonly itemKind: HelpItemKind | null;
  readonly requestType: HelpRequestType | null;
  readonly sport: AthletesSport | null;
  readonly subcategoryId: string | null;
  readonly needId: string | null;
  readonly customNeed: string | null;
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
    readonly allowsCustomText: boolean;
  } | null;
  readonly title: string;
  readonly description: string;
  readonly quantityNeeded: number | null;
  readonly sizeLabel: string | null;
  readonly conditionPreference: RequestConditionPreference | null;
  readonly placeId: string | null;
  readonly city: string | null;
  readonly houma: string | null;
  readonly fullAddress: string | null;
  readonly locationNote: string | null;
  readonly image: {
    readonly id: string;
    readonly source: "UPLOAD" | "EXTERNAL_URL";
    readonly contentType: "image/jpeg" | "image/png" | "image/webp" | null;
    readonly sizeBytes: number | null;
    readonly updatedAt: Date;
  } | null;
  readonly neededByAt: Date | null;
  readonly expiresAt: Date | null;
  readonly status: HelpRequestStatus;
  readonly fulfilledAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface HelpRequestResponseRecord {
  readonly id: string;
  readonly requestId: string;
  readonly responderUserId: string;
  readonly message: string;
  readonly status: HelpRequestResponseStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly acceptedAt: Date | null;
  readonly declinedAt: Date | null;
  readonly withdrawnAt: Date | null;
}

export interface HelpRequestPage {
  readonly items: readonly HelpRequestRecord[];
  readonly nextCursor: string | null;
}

export type HelpRequestCreatePersistenceInput = Omit<
  HelpRequestCreateInput,
  "category" | "itemKind"
> & {
  readonly category: HelpCategory;
  readonly itemKind?: HelpItemKind | null;
};

export interface RequestRepository {
  create(
    createdByUserId: string,
    input: HelpRequestCreatePersistenceInput,
  ): Promise<HelpRequestRecord>;
  listPublic(
    input: HelpRequestListQuery & { readonly discoveryAt?: Date },
  ): Promise<HelpRequestPage>;
  getPublic(id: string): Promise<HelpRequestRecord | null>;
  listVisibleToMember(
    userId: string,
    input: HelpRequestListQuery & { readonly discoveryAt?: Date },
  ): Promise<HelpRequestPage>;
  getVisibleToMember(userId: string, id: string): Promise<HelpRequestRecord | null>;
  getById(id: string): Promise<HelpRequestRecord | null>;
  createResponse(
    requestId: string,
    responderUserId: string,
    message: string,
  ): Promise<HelpRequestResponseRecord | null>;
  listResponses(requestId: string): Promise<readonly HelpRequestResponseRecord[]>;
  getResponseById(requestId: string, responseId: string): Promise<HelpRequestResponseRecord | null>;
  getResponseByResponder(
    requestId: string,
    responderUserId: string,
  ): Promise<HelpRequestResponseRecord | null>;
  acceptResponse(requestId: string, responseId: string): Promise<HelpRequestResponseRecord | null>;
  declineResponse(requestId: string, responseId: string): Promise<HelpRequestResponseRecord | null>;
  withdrawResponse(
    requestId: string,
    responseId: string,
  ): Promise<HelpRequestResponseRecord | null>;
  transitionRequestStatus(
    id: string,
    from: readonly HelpRequestStatus[],
    to: HelpRequestStatus,
  ): Promise<HelpRequestRecord | null>;
  expireDue(now: Date): Promise<number>;
}

export interface RequestVisibilityReader {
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
