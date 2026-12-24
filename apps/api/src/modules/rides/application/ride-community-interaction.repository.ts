import type { RideCommunityKind } from "@hooma/contracts/rides";
export interface RideCommunityInteractionRecord {
  readonly requesterUserId: string;
}

export interface RideCommunityInteractionRepository {
  getActiveCommunityRequest(input: {
    readonly viewerUserId: string;
    readonly communityId: string;
    readonly kind?: RideCommunityKind;
    readonly requestId: string;
  }): Promise<RideCommunityInteractionRecord | null>;
}
