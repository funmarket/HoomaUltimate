import {
  PITCH_SLOT_DURATION_MESSAGE,
  type PitchResourceCreateInput,
  type PitchResourceSummary,
  type PitchResourceUpdateInput,
} from "@hooma/contracts/pitch";
import type { PlatformAdminAccessPort } from "../../../application/platform-admin-access.port.js";
import { PitchResourceError } from "./pitch-resource.error.js";
import type { PitchPlaceAccess } from "./pitch-place-access.js";
import type { PitchResourceRepository } from "./pitch-resource.repository.js";

export class PitchResourceService {
  constructor(
    private readonly repository: PitchResourceRepository,
    private readonly places: PitchPlaceAccess,
    private readonly platformAdmin: PlatformAdminAccessPort,
  ) {}

  async listResources(userId: string, placeId: string): Promise<readonly PitchResourceSummary[]> {
    await this.places.getPublic(placeId);
    const isOwner = await this.places.isVerifiedOwner(placeId, userId);
    if (!isOwner && !(await this.platformAdmin.isPlatformAdmin(userId))) {
      throw new PitchResourceError(
        403,
        "PITCH_MANAGEMENT_ACCESS_DENIED",
        "Verified Place ownership or platform admin access is required to view Pitch resources",
      );
    }
    return this.repository.listForPlace(placeId);
  }

  async createResource(userId: string, placeId: string, input: PitchResourceCreateInput) {
    await this.requireVerifiedOwner(userId, placeId);
    const result = await this.repository.create(userId, placeId, input);
    if (result.kind === "INVALID_SLOT_DURATION") this.throwInvalidSlotDuration();
    if (result.kind === "OWNER_REQUIRED") await this.requireVerifiedOwner(userId, placeId);
    if (result.kind === "APPROVED_PITCH_REQUIRED") this.throwApprovedPitchRequired();
    if (result.kind !== "SAVED") this.throwOwnerRequired();
    return result.resource;
  }

  async updateResource(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchResourceUpdateInput,
  ) {
    await this.requireVerifiedOwner(userId, placeId);
    const result = await this.repository.update(userId, placeId, resourceId, input);
    if (result.kind === "INVALID_SLOT_DURATION") this.throwInvalidSlotDuration();
    if (result.kind === "OWNER_REQUIRED") await this.requireVerifiedOwner(userId, placeId);
    if (result.kind === "APPROVED_PITCH_REQUIRED") this.throwApprovedPitchRequired();
    if (result.kind === "RESOURCE_NOT_FOUND") {
      throw new PitchResourceError(404, "PITCH_RESOURCE_NOT_FOUND", "Pitch resource not found");
    }
    if (result.kind === "RESOURCE_ARCHIVED") {
      throw new PitchResourceError(
        409,
        "PITCH_RESOURCE_ARCHIVED",
        "Archived Pitch resources cannot be edited",
      );
    }
    if (result.kind === "ACTIVE_BOOKING_CONFLICT") {
      throw new PitchResourceError(
        409,
        "PITCH_ACTIVE_BOOKING_CONFLICT",
        "This change conflicts with an active Pitch booking",
      );
    }
    if (result.kind !== "SAVED") this.throwOwnerRequired();
    return result.resource;
  }

  async archiveResource(userId: string, placeId: string, resourceId: string) {
    await this.requireVerifiedOwner(userId, placeId);
    const result = await this.repository.archive(userId, placeId, resourceId);
    if (result.kind === "OWNER_REQUIRED") await this.requireVerifiedOwner(userId, placeId);
    if (result.kind === "APPROVED_PITCH_REQUIRED") this.throwApprovedPitchRequired();
    if (result.kind === "RESOURCE_NOT_FOUND") {
      throw new PitchResourceError(404, "PITCH_RESOURCE_NOT_FOUND", "Pitch resource not found");
    }
    if (result.kind === "RESOURCE_ARCHIVED") {
      throw new PitchResourceError(
        409,
        "PITCH_RESOURCE_ARCHIVED",
        "Pitch resource is already archived",
      );
    }
    if (result.kind === "ACTIVE_BOOKING_CONFLICT") {
      throw new PitchResourceError(
        409,
        "PITCH_ACTIVE_BOOKING_CONFLICT",
        "Cancel or complete active Pitch bookings before archiving this resource",
      );
    }
    if (result.kind !== "SAVED") this.throwOwnerRequired();
    return result.resource;
  }

  private async requireVerifiedOwner(userId: string, placeId: string): Promise<void> {
    await this.places.getPublic(placeId);
    if (await this.places.isVerifiedOwner(placeId, userId)) return;
    this.throwOwnerRequired();
  }

  private throwInvalidSlotDuration(): never {
    throw new PitchResourceError(400, "PITCH_INVALID_SLOT_DURATION", PITCH_SLOT_DURATION_MESSAGE);
  }

  private throwOwnerRequired(): never {
    throw new PitchResourceError(
      403,
      "VERIFIED_PLACE_OWNER_REQUIRED",
      "Verified Place ownership is required to manage Pitch resources",
    );
  }

  private throwApprovedPitchRequired(): never {
    throw new PitchResourceError(
      409,
      "APPROVED_PITCH_REQUIRED",
      "Only an approved Pitch can have rentable resources",
    );
  }
}
