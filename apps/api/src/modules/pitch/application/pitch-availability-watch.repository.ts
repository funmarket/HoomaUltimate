import type { PitchAvailabilityWatchSummary } from "@hooma/contracts/pitch";
import type { PitchRentalConflict, PitchRentalQuoteFacts } from "./pitch-rental-quote.policy.js";

export type PitchAvailabilityWatchEligibility = "WATCHABLE" | "NOT_BOOKABLE" | "NOT_OCCUPIED";

export type PitchAvailabilityWatchCreateOutcome =
  | { readonly kind: "CREATED" | "IDEMPOTENT"; readonly watch: PitchAvailabilityWatchSummary }
  | { readonly kind: "RESOURCE_NOT_FOUND" | "NOT_BOOKABLE" | "NOT_OCCUPIED" };

export type PitchAvailabilityWatchCancelOutcome =
  { readonly kind: "CANCELLED" | "ALREADY_CLOSED" } | { readonly kind: "NOT_FOUND" };

export interface PitchAvailabilityWatchRepository {
  createIfOccupied(input: {
    readonly userId: string;
    readonly placeId: string;
    readonly resourceId: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly now: Date;
    readonly evaluate: (
      facts: PitchRentalQuoteFacts,
      conflicts: readonly PitchRentalConflict[],
      now: Date,
    ) => PitchAvailabilityWatchEligibility;
  }): Promise<PitchAvailabilityWatchCreateOutcome>;
  cancel(userId: string, watchId: string, now: Date): Promise<PitchAvailabilityWatchCancelOutcome>;
}
