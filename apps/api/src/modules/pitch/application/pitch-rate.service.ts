import {
  PITCH_SLOT_DURATION_MESSAGE,
  pitchResourcePricingUpdateSchema,
  type PitchResourcePricingSummary,
  type PitchResourcePricingUpdateInput,
} from "@hooma/contracts/pitch";
import type { PlatformAdminAccessPort } from "../../../application/platform-admin-access.port.js";
import type { PitchPlaceAccess } from "./pitch-place-access.js";
import { PitchRateError } from "./pitch-rate.error.js";
import type { PitchRateRepository } from "./pitch-rate.repository.js";

export class PitchRateService {
  constructor(
    private readonly repository: PitchRateRepository,
    private readonly places: PitchPlaceAccess,
    private readonly platformAdmin: PlatformAdminAccessPort,
  ) {}

  async getPricing(
    userId: string,
    placeId: string,
    resourceId: string,
  ): Promise<PitchResourcePricingSummary> {
    await this.requireReadAccess(userId, placeId);
    const pricing = await this.repository.getPricing(placeId, resourceId);
    if (!pricing)
      throw new PitchRateError(404, "PITCH_RESOURCE_NOT_FOUND", "Pitch resource not found");
    return pricing;
  }

  async updatePricing(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchResourcePricingUpdateInput,
  ): Promise<PitchResourcePricingSummary> {
    await this.requireVerifiedOwner(userId, placeId);
    const parsed = pitchResourcePricingUpdateSchema.safeParse(input);
    if (!parsed.success) {
      throw new PitchRateError(
        400,
        "INVALID_PITCH_PRICING",
        parsed.error.issues[0]?.message ?? "Invalid Pitch resource pricing",
      );
    }
    const outcome = await this.repository.replacePricing(userId, placeId, resourceId, parsed.data);
    switch (outcome.kind) {
      case "SAVED":
        return outcome.pricing;
      case "INVALID_SLOT_DURATION":
        throw new PitchRateError(400, "PITCH_INVALID_SLOT_DURATION", PITCH_SLOT_DURATION_MESSAGE);
      case "ACTIVE_BOOKING_CONFLICT":
        throw new PitchRateError(
          409,
          "PITCH_ACTIVE_BOOKING_CONFLICT",
          "This change conflicts with an active Pitch booking",
        );
      case "STALE_CONFIGURATION":
        throw new PitchRateError(
          409,
          "PITCH_CONFIGURATION_CHANGED",
          "Field duration or rates changed elsewhere. Review the current saved rates before saving your draft.",
        );
      case "OWNER_REQUIRED":
        throw new PitchRateError(
          403,
          "VERIFIED_PLACE_OWNER_REQUIRED",
          "Verified Place ownership is required",
        );
      case "APPROVED_PITCH_REQUIRED":
        throw new PitchRateError(
          409,
          "APPROVED_PITCH_REQUIRED",
          "Only approved Pitches may configure rates",
        );
      case "RESOURCE_NOT_FOUND":
        throw new PitchRateError(404, "PITCH_RESOURCE_NOT_FOUND", "Pitch resource not found");
      case "RESOURCE_ARCHIVED":
        throw new PitchRateError(
          409,
          "PITCH_RESOURCE_ARCHIVED",
          "Archived Pitch resources cannot be priced",
        );
    }
  }

  private async requireReadAccess(userId: string, placeId: string): Promise<void> {
    await this.places.getPublic(placeId);
    if (
      (await this.places.isVerifiedOwner(placeId, userId)) ||
      (await this.platformAdmin.isPlatformAdmin(userId))
    )
      return;
    throw new PitchRateError(
      403,
      "PITCH_MANAGEMENT_ACCESS_DENIED",
      "Pitch pricing is not available to this account",
    );
  }

  private async requireVerifiedOwner(userId: string, placeId: string): Promise<void> {
    await this.places.getPublic(placeId);
    if (await this.places.isVerifiedOwner(placeId, userId)) return;
    throw new PitchRateError(
      403,
      "VERIFIED_PLACE_OWNER_REQUIRED",
      "Verified Place ownership is required to manage rates",
    );
  }
}
