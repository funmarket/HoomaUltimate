import { countryTimeZones, resolveCountryTimeZone } from "@hooma/contracts/time/iana-time-zone";
import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import {
  withinRadiusNearestFirst,
  type GeographicNearbyQuery,
} from "@hooma/contracts/geolocation/nearby";
import {
  contactPhoneSchema,
  placePitchListingUpdateSchema,
  placeUpdateSchema,
  placeVenueLocationUpdateSchema,
} from "@hooma/contracts/places";
import type {
  PlaceOwnershipClaimInput,
  PlaceSuggestionInput,
  PlaceUpdateInput,
  PlaceVenueLocationUpdateInput,
} from "@hooma/contracts/places";
import type { PlatformAdminAccessPort } from "../../../application/platform-admin-access.port.js";
import { AppError } from "../../../http/errors/app-error.js";
import {
  resolvePlaceImageFields,
  type ExternalPlaceImageResolver,
} from "./external-place-image-resolver.js";
import type { PlaceModerationDecision, PlaceRepository } from "./place.repository.js";

const PUBLIC_NEARBY_RESULT_LIMIT = 100;

export class PlaceService {
  constructor(
    private readonly repository: PlaceRepository,
    private readonly platformAdmin: PlatformAdminAccessPort,
    private readonly imageResolver: ExternalPlaceImageResolver,
  ) {}

  listHomePlaces(limit: number) {
    return this.repository.listHomePlaces(limit);
  }

  listPublic() {
    return this.repository.listPublic();
  }

  listMine(userId: string, after?: string) {
    return this.repository.listMine(userId, after);
  }

  /** Public approved Places within the radius of an explicit device position, nearest first. */
  async listPublicNearby(query: GeographicNearbyQuery) {
    const candidates = await this.repository.listPublic(query);
    return withinRadiusNearestFirst(candidates, query, query.radiusKm, (place) =>
      isGeographicCoordinates(place) ? place : null,
    ).slice(0, PUBLIC_NEARBY_RESULT_LIMIT);
  }

  async getPublic(placeId: string) {
    const place = await this.repository.getApproved(placeId);
    if (!place) throw new AppError(404, "PLACE_NOT_FOUND", "Approved Place not found");
    return place;
  }

  async getManaged(userId: string, placeId: string) {
    await this.requireManage(userId, placeId);
    const place = await this.repository.getManaged(placeId);
    if (!place) throw new AppError(404, "PLACE_NOT_FOUND", "Place not found");
    return place;
  }

  async suggest(userId: string, input: PlaceSuggestionInput) {
    if (input.intent !== "VENUES" && input.imageUrls.length > 4) {
      throw new AppError(
        400,
        "PLACE_IMAGE_LIMIT_REACHED",
        "A regular Place submission accepts at most four image links",
      );
    }
    const businessPhone =
      input.intent === "VENUES" ? contactPhoneSchema.safeParse(input.phone) : null;
    if (
      input.intent === "VENUES" &&
      (input.submissionOrigin !== "OWNER" || !businessPhone?.success)
    ) {
      throw new AppError(
        400,
        "PLACE_VENUE_CONTACT_REQUIRED",
        "A venue submission requires a business phone and an ownership claim",
      );
    }
    let submission = businessPhone?.success ? { ...input, phone: businessPhone.data } : input;
    if (submission.intent === "VENUES") {
      const countryCode = submission.countryCode;
      const supplied =
        submission.venueLocation && submission.venueLocation.countryCode === countryCode
          ? submission.venueLocation.timezone
          : undefined;
      const timezone = countryCode
        ? (resolveCountryTimeZone(countryCode, supplied) ??
          (!countryTimeZones(countryCode).length ? supplied : undefined))
        : undefined;
      if (!countryCode || !timezone) {
        throw new AppError(
          400,
          "PLACE_VENUE_TIMEZONE_REQUIRED",
          "Choose the venue's local time zone",
        );
      }
      submission = { ...submission, venueLocation: { countryCode, timezone } };
    }
    const resolvedInput = await resolvePlaceImageFields(submission, this.imageResolver);
    return this.repository.suggest(userId, resolvedInput);
  }

  async update(userId: string, placeId: string, input: PlaceUpdateInput) {
    await this.requireManage(userId, placeId);
    const metadata = placeUpdateSchema.parse(input);
    try {
      return await this.repository.update(placeId, metadata);
    } catch (error) {
      if (error instanceof Error && error.message === "PLACE_ALREADY_EXISTS") {
        throw new AppError(
          409,
          "PLACE_ALREADY_EXISTS",
          "Another canonical Place already matches this identity",
        );
      }
      throw error;
    }
  }

  canEditPitchListing(placeId: string, userId: string) {
    return this.repository.canEditPitchListing(placeId, userId);
  }

  async updatePitchListing(userId: string, placeId: string, input: PlaceUpdateInput) {
    const metadata = placePitchListingUpdateSchema.parse(input);
    if (await this.platformAdmin.isPlatformAdmin(userId))
      return this.update(userId, placeId, metadata);
    try {
      const updated = await this.repository.updatePitchListing(placeId, userId, metadata);
      if (!updated) {
        throw new AppError(
          403,
          "PITCH_LISTING_EDIT_FORBIDDEN",
          "The original publisher may edit only before verified ownership is established",
        );
      }
      return updated;
    } catch (error) {
      if (error instanceof Error && error.message === "PLACE_ALREADY_EXISTS") {
        throw new AppError(
          409,
          "PLACE_ALREADY_EXISTS",
          "Another canonical Place already matches this identity",
        );
      }
      throw error;
    }
  }

  async updateVenueLocation(userId: string, placeId: string, input: PlaceVenueLocationUpdateInput) {
    const location = placeVenueLocationUpdateSchema.parse(input);
    if (!(await this.repository.hasVerifiedOwnership(placeId, userId))) {
      throw new AppError(
        403,
        "PLACE_VERIFIED_OWNER_REQUIRED",
        "Verified Place ownership is required to update venue country and time zone",
      );
    }
    const updated = await this.repository.updateVenueLocation(userId, placeId, location);
    if (!updated) {
      throw new AppError(
        403,
        "PLACE_VERIFIED_OWNER_REQUIRED",
        "An active approved Place with verified ownership is required to update venue location",
      );
    }
    return updated;
  }

  async archive(userId: string, placeId: string) {
    await this.requireManage(userId, placeId);
    const place = await this.repository.getManaged(placeId);
    if (!place) throw new AppError(404, "PLACE_NOT_FOUND", "Place not found");
    if (place.archivedAt) return { ok: true };
    await this.repository.archive(placeId);
    return { ok: true };
  }

  async claimOwnership(userId: string, placeId: string, input: PlaceOwnershipClaimInput) {
    const place = await this.repository.getApproved(placeId);
    if (!place) throw new AppError(404, "PLACE_NOT_FOUND", "Approved Place not found");
    if (await this.repository.hasVerifiedOwnership(placeId, userId)) {
      throw new AppError(
        409,
        "PLACE_ALREADY_OWNED",
        "You are already a verified owner of this Place",
      );
    }
    return this.repository.claimOwnership(userId, placeId, input);
  }

  canManage(placeId: string, userId: string) {
    return this.repository.canManage(placeId, userId);
  }

  isVerifiedOwner(placeId: string, userId: string) {
    return this.repository.hasVerifiedOwnership(placeId, userId);
  }

  async pendingPlaces(userId: string) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    return this.repository.pendingPlaces();
  }

  async pendingOwnershipClaims(userId: string) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    return this.repository.pendingOwnershipClaims();
  }

  async reviewPlace(userId: string, placeId: string, input: PlaceModerationDecision) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    if (!(await this.repository.reviewPlace(userId, placeId, input))) {
      throw new AppError(409, "PLACE_REVIEW_NOT_PENDING", "This Place review is no longer pending");
    }
    return { ok: true };
  }

  async reviewOwnershipClaim(userId: string, claimId: string, input: PlaceModerationDecision) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    if (!(await this.repository.reviewOwnershipClaim(userId, claimId, input))) {
      throw new AppError(
        409,
        "PLACE_OWNERSHIP_REVIEW_NOT_PENDING",
        "This Place ownership review is no longer pending",
      );
    }
    return { ok: true };
  }

  private async requireManage(userId: string, placeId: string): Promise<void> {
    if (await this.repository.canManage(placeId, userId)) return;
    if (await this.platformAdmin.isPlatformAdmin(userId)) return;
    throw new AppError(403, "PLACE_MANAGE_FORBIDDEN", "Place owner or App Admin access required");
  }
}
