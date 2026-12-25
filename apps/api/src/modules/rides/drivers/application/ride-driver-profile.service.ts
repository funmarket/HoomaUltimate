import {
  hasDisplayConsent,
  isCompleteRegistration,
  serializeProfile,
  serializeRegistration,
} from "./ride-driver-registration.js";
import type { RideDriverPhotoStore } from "./ride-driver-photo.store.js";
import {
  RIDE_DRIVER_DISPLAY_SLOTS,
  rideDriverRegistrationDraftSchema,
  rideDriverRegistrationCompleteSchema,
  type RideDriverRegistration,
  type RideDriverRegistrationDraft,
  type RideDriverRegistrationComplete,
  type RideDriverRegistrationSlot,
  type RideDriverDisplaySlot,
} from "@hooma/contracts/rides";
import type { StoredObject } from "@hooma/storage";
import type {
  RideDriverProfileAccessReader,
  RideDriverProfileRepository,
} from "./ride-driver-profile.repository.js";
import { RideError } from "../../shared/domain/ride-error.js";
import type { PlatformAdminAccessPort } from "../../../../application/platform-admin-access.port.js";

export interface RideOfferPhotoSnapshotWriter {
  copy(driverUserId: string, offerId: string, photo: StoredObject): Promise<void>;
}

export class RideDriverProfileService {
  private readonly registrationUploads = new Set<string>();
  constructor(
    private readonly repository: RideDriverProfileRepository,
    private readonly photos: RideDriverPhotoStore,
    private readonly access: RideDriverProfileAccessReader,
    private readonly offerPhotoSnapshotWriter: RideOfferPhotoSnapshotWriter,
    private readonly platformAdmin?: PlatformAdminAccessPort,
  ) {}

  async getMine(userId: string) {
    const [profile, driverStatus] = await Promise.all([
      this.repository.get(userId),
      this.repository.hasQualifyingDriverActivity(userId),
    ]);
    return {
      profile: profile ? serializeProfile(profile, `/api/v1/rides/driver-profile/photo`) : null,
      driverStatus,
    };
  }

  async saveMine(
    userId: string,
    input: {
      readonly make: string;
      readonly model: string;
      readonly year?: number | null;
      readonly color?: string | null;
    },
  ) {
    const currentYear = new Date().getUTCFullYear();
    if (input.year != null && input.year > currentYear + 1) {
      throw new RideError("RIDE_DRIVER_PROFILE_INVALID", "Vehicle year is out of range");
    }
    const profile = await this.repository.saveVehicle({
      userId,
      vehicleMake: input.make.trim(),
      vehicleModel: input.model.trim(),
      vehicleYear: input.year ?? null,
      vehicleColor: input.color?.trim() || null,
    });
    return serializeProfile(profile, "/api/v1/rides/driver-profile/photo");
  }

  async getRegistration(userId: string): Promise<RideDriverRegistration> {
    return serializeRegistration(await this.repository.getRegistration(userId));
  }

  async requireDriverCard(userId: string): Promise<void> {
    const record = await this.repository.getRegistration(userId);
    if (record && isCompleteRegistration(record)) return;
    throw new RideError(
      "RIDE_DRIVER_REGISTRATION_INCOMPLETE",
      "Create your Driver Card before driving on HOOMA Ride",
    );
  }

  async saveRegistrationDraft(userId: string, input: RideDriverRegistrationDraft) {
    return serializeRegistration(
      await this.repository.saveRegistration(
        userId,
        rideDriverRegistrationDraftSchema.parse(input),
      ),
    );
  }

  async completeRegistration(userId: string, input: RideDriverRegistrationComplete) {
    const { safetyVersion, ...draft } = rideDriverRegistrationCompleteSchema.parse(input);
    return serializeRegistration(
      await this.repository.saveRegistration(userId, draft, safetyVersion),
    );
  }

  async setDisplayPolicyConsent(userId: string, version: string | null) {
    const record = await this.repository.setDisplayPolicyConsent(userId, version);
    if (!record) {
      throw new RideError("RIDE_DRIVER_PROFILE_NOT_FOUND", "Complete your Driver Card first");
    }
    return serializeRegistration(record);
  }

  async uploadRegistrationPhoto(
    userId: string,
    slot: RideDriverRegistrationSlot,
    input: { readonly contentType: string; readonly body: Uint8Array },
  ) {
    if (this.registrationUploads.size >= 4 || this.registrationUploads.has(userId)) {
      throw new RideError(
        "RIDE_DRIVER_REGISTRATION_UPLOAD_BUSY",
        "Another photo is being processed. Try again shortly.",
      );
    }
    this.registrationUploads.add(userId);
    try {
      await this.uploadPhoto(userId, input, slot);
      return this.getRegistration(userId);
    } finally {
      this.registrationUploads.delete(userId);
    }
  }

  async privateRegistrationPhoto(
    userId: string,
    slot: RideDriverRegistrationSlot,
  ): Promise<StoredObject> {
    const photo = (await this.repository.getRegistration(userId))?.photos.find(
      (value) => value.slot === slot,
    );
    if (!photo)
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Registration photo not found");
    return this.photos.readOriginal({ userId, photo });
  }

  async adminRegistrationPhoto(
    adminUserId: string,
    userId: string,
    slot: RideDriverRegistrationSlot,
    reviewRevision: string,
  ): Promise<StoredObject> {
    await this.requireAdmin(adminUserId);
    const record = await this.repository.getRegistration(userId);
    const photo =
      record?.displayReviewRevision === reviewRevision
        ? record.photos.find((value) => value.slot === slot)
        : undefined;
    if (!photo) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Registration photo not found");
    }
    return this.photos.readOriginal({ userId, photo });
  }

  async uploadApprovedDisplayPhoto(
    adminUserId: string,
    userId: string,
    slot: RideDriverDisplaySlot,
    reviewRevision: string,
    input: { readonly contentType: string; readonly body: Uint8Array },
  ) {
    await this.requireAdmin(adminUserId);
    if (!RIDE_DRIVER_DISPLAY_SLOTS.includes(slot)) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Display photo slot is invalid");
    }
    const record = await this.repository.getRegistration(userId);
    if (
      !record ||
      !isCompleteRegistration(record) ||
      !hasDisplayConsent(record) ||
      !record.photos.some((photo) => photo.slot === slot)
    ) {
      throw new RideError(
        "RIDE_DRIVER_REGISTRATION_INCOMPLETE",
        "A complete, consented Driver Card is required for display approval",
      );
    }
    if (record.displayReviewRevision !== reviewRevision) {
      throw new RideError(
        "RIDE_DRIVER_DISPLAY_REVIEW_STALE",
        "Registration evidence changed. Refresh the review before approving a display photo.",
      );
    }
    await this.photos.saveDisplay(adminUserId, userId, slot, reviewRevision, input);
    return { approved: true as const, registration: await this.getRegistration(userId) };
  }

  async approvedDisplayPhoto(
    userId: string,
    slot: RideDriverDisplaySlot,
    variant: "card" | "thumb",
    expectedMediaId?: string,
  ): Promise<StoredObject> {
    const record = await this.repository.getRegistration(userId);
    const photo = record?.photos.find((value) => value.slot === slot)?.display;
    if (
      !record ||
      !hasDisplayConsent(record) ||
      !photo ||
      (expectedMediaId !== undefined && photo.mediaId !== expectedMediaId)
    ) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND",
        "Approved display photo not found",
      );
    }
    return this.photos.readDisplay(userId, photo, variant);
  }

  /** The driver's own registration photo, for a matched passenger's Driver Card. */
  async cardRegistrationPhoto(
    userId: string,
    slot: RideDriverDisplaySlot,
    mediaId: string,
  ): Promise<StoredObject> {
    const record = await this.repository.getRegistration(userId);
    const photo = record?.photos.find((value) => value.slot === slot && value.mediaId === mediaId);
    if (!record || !hasDisplayConsent(record) || !photo) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Registration photo not found");
    }
    return this.photos.readOriginal({ userId, photo });
  }

  async uploadPhoto(
    userId: string,
    input: { readonly contentType: string; readonly body: Uint8Array },
    slot?: RideDriverRegistrationSlot,
  ) {
    if (!(await this.repository.get(userId))) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_NOT_FOUND",
        "Save vehicle details before adding a photo",
      );
    }
    return serializeProfile(
      await this.photos.saveOriginal(userId, input, slot),
      "/api/v1/rides/driver-profile/photo",
    );
  }

  async deletePhoto(userId: string): Promise<void> {
    if (!(await this.repository.deletePhoto(userId))) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Vehicle photo not found");
    }
  }

  async deleteMine(userId: string): Promise<void> {
    if (!(await this.repository.deleteVehicle(userId))) {
      throw new RideError("RIDE_DRIVER_PROFILE_NOT_FOUND", "Vehicle profile not found");
    }
  }

  async privatePhoto(userId: string): Promise<StoredObject> {
    const profile = await this.repository.get(userId);
    if (!profile?.photo)
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Vehicle photo not found");
    return this.photos.readOriginal(profile);
  }

  async publicPhoto(username: string): Promise<StoredObject> {
    const { userId, mediaId } = await this.publicDisplayPhotoAccess(username);
    const stored = await this.approvedDisplayPhoto(userId, "FRONT", "card", mediaId);
    const current = await this.publicDisplayPhotoAccess(username);
    if (current.userId !== userId || current.mediaId !== mediaId)
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Vehicle photo not found");
    return stored;
  }

  private async publicDisplayPhotoAccess(username: string) {
    const access = await this.access.forPublicUsername(username);
    if (!access?.showVehicle)
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Vehicle photo not found");
    const registration = await this.repository.getRegistration(access.userId);
    const photo = registration?.photos.find((item) => item.slot === "FRONT")?.display;
    if (
      !registration ||
      !isCompleteRegistration(registration) ||
      !hasDisplayConsent(registration) ||
      !photo
    )
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Vehicle photo not found");
    return { userId: access.userId, mediaId: photo.mediaId };
  }

  async publicProfile(username: string) {
    const access = await this.access.forPublicUsername(username);
    if (!access) return { driverStatus: null, vehicle: null } as const;
    const [hasActivity, registration] = await Promise.all([
      access.showStatus ? this.repository.hasQualifyingDriverActivity(access.userId) : false,
      access.showVehicle ? this.repository.getRegistration(access.userId) : null,
    ]);
    const mayShowVehicle = !!(
      registration &&
      isCompleteRegistration(registration) &&
      hasDisplayConsent(registration)
    );
    return {
      driverStatus: hasActivity ? ("DRIVER" as const) : null,
      vehicle:
        mayShowVehicle && registration
          ? {
              make: registration.profile.vehicleMake,
              model: registration.profile.vehicleModel,
              year: registration.profile.vehicleYear,
              color: registration.profile.vehicleColor,
              photoUrl: registration.photos.some((photo) => photo.slot === "FRONT" && photo.display)
                ? `/api/public/v1/rides/driver-profile/${encodeURIComponent(username)}/photo`
                : null,
            }
          : null,
    };
  }

  async copyPhotoToOffer(userId: string, offerId: string): Promise<{ copied: true }> {
    const profile = await this.repository.get(userId);
    if (!profile?.photo) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Default vehicle photo not found");
    }
    const photo = await this.photos.readOriginal(profile);
    await this.offerPhotoSnapshotWriter.copy(userId, offerId, photo);
    return { copied: true };
  }

  private async requireAdmin(userId: string): Promise<void> {
    if (!this.platformAdmin) {
      throw new RideError("RIDE_DRIVER_PROFILE_NOT_FOUND", "App Admin review is unavailable");
    }
    await this.platformAdmin.requirePlatformAdmin(userId);
  }
}
