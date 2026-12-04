import type {
  StadiumPlaceOption,
  StadiumReviewItem,
  StadiumSubmission,
} from "@hooma/contracts/places";
import type { PlaceModerationDecision } from "./place.repository.js";

export type StadiumSubmissionOutcome =
  "SUBMITTED" | "PLACE_UNAVAILABLE" | "ALREADY_QUEUED_OR_APPROVED";
export type StadiumReviewOutcome =
  "REVIEWED" | "NOT_PENDING" | "PLACE_UNAVAILABLE" | "POSSIBLE_DUPLICATE";

export interface StadiumClassificationRepository {
  searchPlaces(query: string): Promise<readonly StadiumPlaceOption[]>;
  reviewItems(): Promise<readonly StadiumReviewItem[]>;
  submit(actorUserId: string, input: StadiumSubmission): Promise<StadiumSubmissionOutcome>;
  review(
    actorUserId: string,
    reviewId: string,
    input: PlaceModerationDecision,
  ): Promise<StadiumReviewOutcome>;
}
