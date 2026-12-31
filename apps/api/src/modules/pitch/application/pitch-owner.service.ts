import type {
  PitchApplicationInput,
  PitchManagementState,
  PitchListingSummaryUpdateInput,
} from "@hooma/contracts/pitch";
import type { PlatformAdminAccessPort } from "../../../application/platform-admin-access.port.js";
import { AppError } from "../../../http/errors/app-error.js";
import type { PitchPlaceAccess } from "./pitch-place-access.js";
import type { PitchRepository } from "./pitch.repository.js";

export class PitchOwnerService {
  constructor(
    private readonly repository: PitchRepository,
    private readonly places: PitchPlaceAccess,
    private readonly platformAdmin: PlatformAdminAccessPort,
  ) {}

  async getManagementState(
    userId: string,
    placeId: string,
  ): Promise<PitchManagementState> {
    const place = await this.places.getPublic(placeId);

    const verifiedOwnership = await this.places.isVerifiedOwner(
      placeId,
      userId,
    );
    if (
      !verifiedOwnership &&
      !(await this.platformAdmin.isPlatformAdmin(userId))
    ) {
      throw new AppError(
        403,
        "PITCH_MANAGEMENT_ACCESS_DENIED",
        "Verified Place ownership or platform admin access is required to manage this Pitch",
      );
    }

    return {
      place,
      verifiedOwnership,
      ...(await this.repository.getManagementState(placeId)),
    };
  }

  async getListingEditor(userId: string, placeId: string) {
    const place = await this.places.getPublic(placeId);
    const verifiedOwner = await this.places.isVerifiedOwner(placeId, userId);
    const originalPublisher = await this.places.canEditPitchListing(
      placeId,
      userId,
    );
    const platformAdmin = await this.platformAdmin.isPlatformAdmin(userId);
    if (!verifiedOwner && !originalPublisher && !platformAdmin) {
      throw new AppError(
        403,
        "PITCH_LISTING_EDIT_FORBIDDEN",
        "Pitch listing edit access required",
      );
    }
    const profile = (await this.repository.getManagementState(placeId))
      .approvedPitch;
    if (!profile)
      throw new AppError(404, "PITCH_NOT_FOUND", "Approved Pitch not found");
    return {
      place,
      role: verifiedOwner
        ? "VERIFIED_OWNER"
        : platformAdmin
          ? "PLATFORM_ADMIN"
          : "ORIGINAL_PUBLISHER",
      summary: profile.summary,
      listingDetails: profile.listingDetails,
    } as const;
  }

  async updateListingSummary(
    userId: string,
    placeId: string,
    input: PitchListingSummaryUpdateInput,
  ) {
    if (
      (await this.platformAdmin.isPlatformAdmin(userId)) ||
      !(await this.places.canEditPitchListing(placeId, userId))
    ) {
      throw new AppError(
        403,
        "PITCH_LISTING_EDIT_FORBIDDEN",
        "Pitch listing edit access required",
      );
    }
    const result = await this.repository.updateListingSummary(
      userId,
      placeId,
      input,
      "LISTING_EDITOR",
    );
    if (result.kind === "EDITOR_REQUIRED") {
      throw new AppError(
        403,
        "PITCH_LISTING_EDIT_FORBIDDEN",
        "Pitch listing edit access required",
      );
    }
    if (result.kind === "APPROVED_PITCH_REQUIRED") {
      throw new AppError(404, "PITCH_NOT_FOUND", "Approved Pitch not found");
    }
    if (result.kind === "REVIEW_PENDING") {
      throw new AppError(
        409,
        "PITCH_REVIEW_PENDING",
        "Resolve the existing Pitch application first",
      );
    }
    return { summary: result.summary, listingDetails: result.listingDetails };
  }

  async submitRevision(
    userId: string,
    placeId: string,
    input: PitchApplicationInput,
  ) {
    await this.places.getPublic(placeId);
    if (!(await this.places.isVerifiedOwner(placeId, userId))) {
      throw new AppError(
        403,
        "VERIFIED_PLACE_OWNER_REQUIRED",
        "Verified Place ownership is required before submitting a Pitch application",
      );
    }
    const application = await this.repository.submitRevision(
      userId,
      placeId,
      input,
    );
    if (application.kind === "OWNER_REQUIRED") {
      throw new AppError(
        403,
        "VERIFIED_PLACE_OWNER_REQUIRED",
        "Verified Place ownership is required before submitting a Pitch application",
      );
    }
    if (application.kind === "DIRECT_UPDATE_REQUIRED") {
      throw new AppError(
        409,
        "PITCH_DIRECT_UPDATE_REQUIRED",
        "Approved Pitch owners update their operational profile directly",
      );
    }
    if (application.kind === "PENDING") {
      throw new AppError(
        409,
        "PITCH_APPLICATION_ALREADY_PENDING",
        "This Pitch already has an application pending review",
      );
    }
    return { id: application.id, status: application.status };
  }

  /**
   * Temporary compatibility adapter for the legacy `PATCH /pitch/:placeId/manage`
   * (ADR-073). It keeps that route's verified-owner gate and its error codes, and
   * delegates the write to the single listing-summary mutation. The retired
   * venue-wide rate is never read or written.
   */
  async updateApprovedProfile(
    userId: string,
    placeId: string,
    input: PitchApplicationInput,
  ) {
    await this.places.getPublic(placeId);
    const ownerRequired = () =>
      new AppError(
        403,
        "VERIFIED_PLACE_OWNER_REQUIRED",
        "Verified Place ownership is required before updating an approved Pitch",
      );

    // Verified ownership is enforced by the repository's owner lock in the write transaction
    // (no check-then-write race with ownership revocation).
    const result = await this.repository.updateListingSummary(
      userId,
      placeId,
      input,
      "VERIFIED_OWNER",
    );
    if (result.kind === "EDITOR_REQUIRED") throw ownerRequired();
    if (result.kind === "APPROVED_PITCH_REQUIRED") {
      throw new AppError(
        409,
        "APPROVED_PITCH_REQUIRED",
        "Only an approved Pitch can be updated directly",
      );
    }
    if (result.kind === "REVIEW_PENDING") {
      throw new AppError(
        409,
        "PITCH_REVIEW_PENDING",
        "Resolve the existing Pitch application before making a direct update",
      );
    }
    return {
      id: result.id,
      summary: result.summary,
      approvedAt: result.approvedAt,
    };
  }
}
