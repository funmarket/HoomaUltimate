import type {
  PitchResourcePricingSummary,
  PitchResourcePricingUpdateInput,
} from "@hooma/contracts/pitch";

export type PitchRateMutationOutcome =
  | { readonly kind: "SAVED"; readonly pricing: PitchResourcePricingSummary }
  | { readonly kind: "OWNER_REQUIRED" }
  | { readonly kind: "APPROVED_PITCH_REQUIRED" }
  | { readonly kind: "RESOURCE_NOT_FOUND" }
  | { readonly kind: "RESOURCE_ARCHIVED" }
  | { readonly kind: "ACTIVE_BOOKING_CONFLICT" }
  | { readonly kind: "INVALID_SLOT_DURATION" }
  | { readonly kind: "STALE_CONFIGURATION" };

export interface PitchRateRepository {
  getPricing(placeId: string, resourceId: string): Promise<PitchResourcePricingSummary | null>;
  replacePricing(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchResourcePricingUpdateInput,
  ): Promise<PitchRateMutationOutcome>;
}
