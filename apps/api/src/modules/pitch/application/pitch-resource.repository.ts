import type {
  PitchResourceCreateInput,
  PitchResourceSummary,
  PitchResourceUpdateInput,
} from "@hooma/contracts/pitch";

export type PitchResourceMutationOutcome =
  | { readonly kind: "SAVED"; readonly resource: PitchResourceSummary }
  | { readonly kind: "OWNER_REQUIRED" }
  | { readonly kind: "APPROVED_PITCH_REQUIRED" }
  | { readonly kind: "RESOURCE_NOT_FOUND" }
  | { readonly kind: "RESOURCE_ARCHIVED" }
  | { readonly kind: "ACTIVE_BOOKING_CONFLICT" }
  | { readonly kind: "INVALID_SLOT_DURATION" };

export interface PitchResourceRepository {
  listForPlace(placeId: string): Promise<readonly PitchResourceSummary[]>;
  listActiveForPlace(placeId: string): Promise<readonly PitchResourceSummary[]>;
  create(
    userId: string,
    placeId: string,
    input: PitchResourceCreateInput,
  ): Promise<PitchResourceMutationOutcome>;
  update(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchResourceUpdateInput,
  ): Promise<PitchResourceMutationOutcome>;
  archive(
    userId: string,
    placeId: string,
    resourceId: string,
  ): Promise<PitchResourceMutationOutcome>;
}
