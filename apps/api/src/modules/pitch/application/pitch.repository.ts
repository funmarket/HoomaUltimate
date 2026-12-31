import type {
  PitchApplicationInput,
  PitchManagementState,
  PitchListingSummaryUpdateInput,
  PitchPlaceSuggestionInput,
  PitchPlaceSuggestionResult,
  PublicPitch,
} from "@hooma/contracts/pitch";
import type { PublicPlaceSummary } from "@hooma/contracts/places";

export type PitchReviewTarget = "INITIAL_SUGGESTION" | "OWNER_REVISION";

export interface PitchModerationDecision {
  readonly decision: "APPROVE" | "REJECT";
  readonly note?: string | null;
}

export interface PendingPitchReview {
  readonly id: string;
  readonly target: PitchReviewTarget;
  readonly status: "PENDING" | "APPROVED" | "REJECTED";
  readonly placeStatus?: "PENDING" | "APPROVED" | "REJECTED";
  readonly summary: string | null;
  readonly listingDetails?:
    import("@hooma/contracts/pitch").PitchListingDetails | null;
  readonly createdAt: string;
  readonly reviewedAt: string | null;
  readonly reviewNote: string | null;
  readonly applicant: {
    readonly userId: string;
    readonly username: string;
    readonly displayName: string;
  };
  readonly place: PublicPlaceSummary;
}

/** Which Places-owned lock authorizes the write, inside the same transaction. */
export type PitchListingSummaryAuthority = "LISTING_EDITOR" | "VERIFIED_OWNER";

export type PitchListingSummaryUpdateOutcome =
  | {
      readonly kind: "UPDATED";
      readonly id: string;
      readonly summary: string;
      readonly listingDetails:
        import("@hooma/contracts/pitch").PitchListingDetails | null;
      readonly approvedAt: string | null;
    }
  | { readonly kind: "EDITOR_REQUIRED" }
  | { readonly kind: "APPROVED_PITCH_REQUIRED" }
  | { readonly kind: "REVIEW_PENDING" };

export type PitchRevisionSubmissionOutcome =
  | { readonly kind: "CREATED"; readonly id: string; readonly status: string }
  | { readonly kind: "OWNER_REQUIRED" }
  | { readonly kind: "DIRECT_UPDATE_REQUIRED" }
  | { readonly kind: "PENDING" };

export interface PitchRepository {
  listApproved(): Promise<readonly PublicPitch[]>;
  /** Returns the subset of the given Place IDs that are approved, registered pitches. */
  filterApprovedPlaceIds(
    placeIds: readonly string[],
  ): Promise<readonly string[]>;
  getApprovedByPlace(placeId: string): Promise<PublicPitch | null>;
  suggestPlace(
    userId: string,
    input: PitchPlaceSuggestionInput,
  ): Promise<PitchPlaceSuggestionResult>;
  getManagementState(
    placeId: string,
  ): Promise<Omit<PitchManagementState, "place" | "verifiedOwnership">>;
  submitRevision(
    userId: string,
    placeId: string,
    input: PitchApplicationInput,
  ): Promise<PitchRevisionSubmissionOutcome>;
  updateListingSummary(
    userId: string,
    placeId: string,
    input: PitchListingSummaryUpdateInput,
    authority: PitchListingSummaryAuthority,
  ): Promise<PitchListingSummaryUpdateOutcome>;
  pending(): Promise<readonly PendingPitchReview[]>;
  pendingInitialPlaceIds(): Promise<readonly string[]>;
  review(
    actorUserId: string,
    target: PitchReviewTarget,
    reviewId: string,
    input: PitchModerationDecision,
  ): Promise<boolean>;
}
