import type {
  PitchResourceScheduleEntry,
  PitchResourceScheduleSummary,
  PitchScheduleBlockCreateInput,
  PitchScheduleBlockSummary,
} from "@hooma/contracts/pitch";

export type PitchScheduleMutationOutcome =
  | { readonly kind: "SAVED" }
  | { readonly kind: "OWNER_REQUIRED" }
  | { readonly kind: "APPROVED_PITCH_REQUIRED" }
  | { readonly kind: "RESOURCE_NOT_FOUND" }
  | { readonly kind: "RESOURCE_ARCHIVED" }
  | { readonly kind: "BLOCK_NOT_FOUND" }
  | { readonly kind: "BLOCK_CANCELLED" }
  | { readonly kind: "ACTIVE_BOOKING_CONFLICT" }
  | { readonly kind: "BLOCK_CONFLICT" };

export interface PitchScheduleRepository {
  listResourceSchedule(
    placeId: string,
    resourceId: string,
  ): Promise<readonly PitchResourceScheduleSummary[]>;
  replaceResourceSchedule(
    userId: string,
    placeId: string,
    resourceId: string,
    entries: readonly PitchResourceScheduleEntry[],
  ): Promise<PitchScheduleMutationOutcome>;
  listScheduleBlocks(
    placeId: string,
    resourceId: string,
  ): Promise<readonly PitchScheduleBlockSummary[]>;
  listActiveBlocks(
    placeId: string,
    resourceId: string,
    rangeStartsAt: Date,
    rangeEndsAt: Date,
  ): Promise<readonly PitchScheduleBlockSummary[]>;
  createScheduleBlock(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchScheduleBlockCreateInput,
  ): Promise<PitchScheduleMutationOutcome>;
  cancelScheduleBlock(
    userId: string,
    placeId: string,
    resourceId: string,
    blockId: string,
  ): Promise<PitchScheduleMutationOutcome>;
}
