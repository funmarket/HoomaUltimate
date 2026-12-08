import type {
  PitchResourceScheduleEntry,
  PitchResourceScheduleSummary,
  PitchScheduleBlockCreateInput,
  PitchScheduleBlockSummary,
} from "@hooma/contracts/pitch";
import {
  pitchResourceScheduleReplaceSchema,
  pitchScheduleBlockCreateSchema,
} from "@hooma/contracts/pitch";
import type { PlatformAdminAccessPort } from "../../../application/platform-admin-access.port.js";
import type { PitchPlaceAccess } from "./pitch-place-access.js";
import { PitchScheduleError } from "./pitch-schedule.error.js";
import type { PitchScheduleRepository } from "./pitch-schedule.repository.js";

export class PitchScheduleService {
  constructor(
    private readonly repository: PitchScheduleRepository,
    private readonly places: PitchPlaceAccess,
    private readonly platformAdmin: PlatformAdminAccessPort,
  ) {}

  async listSchedule(
    userId: string,
    placeId: string,
    resourceId: string,
  ): Promise<readonly PitchResourceScheduleSummary[]> {
    await this.requireReadAccess(userId, placeId);
    return this.repository.listResourceSchedule(placeId, resourceId);
  }

  async replaceSchedule(
    userId: string,
    placeId: string,
    resourceId: string,
    entries: readonly PitchResourceScheduleEntry[],
  ): Promise<readonly PitchResourceScheduleSummary[]> {
    await this.requireVerifiedOwner(userId, placeId);
    const validation = pitchResourceScheduleReplaceSchema.safeParse(entries);
    if (!validation.success) {
      throw new PitchScheduleError(
        400,
        "INVALID_PITCH_SCHEDULE",
        validation.error.issues[0]?.message ?? "Invalid Pitch schedule",
      );
    }
    const outcome = await this.repository.replaceResourceSchedule(
      userId,
      placeId,
      resourceId,
      validation.data,
    );
    this.assertMutationSucceeded(outcome);
    return this.repository.listResourceSchedule(placeId, resourceId);
  }

  async listBlocks(
    userId: string,
    placeId: string,
    resourceId: string,
  ): Promise<readonly PitchScheduleBlockSummary[]> {
    await this.requireReadAccess(userId, placeId);
    return this.repository.listScheduleBlocks(placeId, resourceId);
  }

  async createBlock(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchScheduleBlockCreateInput,
  ): Promise<readonly PitchScheduleBlockSummary[]> {
    await this.requireVerifiedOwner(userId, placeId);
    const validation = pitchScheduleBlockCreateSchema.safeParse(input);
    if (!validation.success) {
      throw new PitchScheduleError(
        400,
        "INVALID_PITCH_SCHEDULE_BLOCK",
        validation.error.issues[0]?.message ?? "Invalid Pitch schedule block",
      );
    }
    const outcome = await this.repository.createScheduleBlock(
      userId,
      placeId,
      resourceId,
      validation.data,
    );
    this.assertMutationSucceeded(outcome);
    return this.repository.listScheduleBlocks(placeId, resourceId);
  }

  async cancelBlock(
    userId: string,
    placeId: string,
    resourceId: string,
    blockId: string,
  ): Promise<readonly PitchScheduleBlockSummary[]> {
    await this.requireVerifiedOwner(userId, placeId);
    const outcome = await this.repository.cancelScheduleBlock(userId, placeId, resourceId, blockId);
    this.assertMutationSucceeded(outcome);
    return this.repository.listScheduleBlocks(placeId, resourceId);
  }

  private async requireReadAccess(userId: string, placeId: string): Promise<void> {
    await this.places.getPublic(placeId);
    if (
      (await this.places.isVerifiedOwner(placeId, userId)) ||
      (await this.platformAdmin.isPlatformAdmin(userId))
    ) {
      return;
    }
    throw new PitchScheduleError(
      403,
      "PITCH_MANAGEMENT_ACCESS_DENIED",
      "Verified Place ownership or platform admin access is required to view Pitch schedules",
    );
  }

  private async requireVerifiedOwner(userId: string, placeId: string): Promise<void> {
    await this.places.getPublic(placeId);
    if (await this.places.isVerifiedOwner(placeId, userId)) return;
    throw new PitchScheduleError(
      403,
      "VERIFIED_PLACE_OWNER_REQUIRED",
      "Verified Place ownership is required to manage Pitch schedules and blocks",
    );
  }

  private assertMutationSucceeded(
    outcome: Awaited<ReturnType<PitchScheduleRepository["replaceResourceSchedule"]>>,
  ): void {
    switch (outcome.kind) {
      case "SAVED":
        return;
      case "OWNER_REQUIRED":
        throw new PitchScheduleError(
          403,
          "VERIFIED_PLACE_OWNER_REQUIRED",
          "Verified Place ownership is required",
        );
      case "APPROVED_PITCH_REQUIRED":
        throw new PitchScheduleError(
          409,
          "APPROVED_PITCH_REQUIRED",
          "Only an approved Pitch can be scheduled",
        );
      case "RESOURCE_NOT_FOUND":
        throw new PitchScheduleError(404, "PITCH_RESOURCE_NOT_FOUND", "Pitch resource not found");
      case "RESOURCE_ARCHIVED":
        throw new PitchScheduleError(
          409,
          "PITCH_RESOURCE_ARCHIVED",
          "Archived Pitch resources cannot be scheduled",
        );
      case "BLOCK_NOT_FOUND":
        throw new PitchScheduleError(
          404,
          "PITCH_SCHEDULE_BLOCK_NOT_FOUND",
          "Pitch schedule block not found",
        );
      case "BLOCK_CANCELLED":
        throw new PitchScheduleError(
          409,
          "PITCH_SCHEDULE_BLOCK_CANCELLED",
          "Pitch schedule block is already cancelled",
        );
      case "ACTIVE_BOOKING_CONFLICT":
        throw new PitchScheduleError(
          409,
          "PITCH_ACTIVE_BOOKING_CONFLICT",
          "This change conflicts with an active Pitch booking",
        );
      case "BLOCK_CONFLICT":
        throw new PitchScheduleError(
          409,
          "PITCH_SCHEDULE_BLOCK_CONFLICT",
          "That time is already blocked or reserved on this field",
        );
    }
  }
}
