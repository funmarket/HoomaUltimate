import { randomUUID } from "node:crypto";
import {
  buildMediaObjectKey,
  MediaProcessingError,
  PHOTO_STANDARD,
  processMedia,
  writeMediaVariants,
  MediaVariantWriteError,
  type MediaInputContentType,
  type MediaStorageScope,
} from "@hooma/media-processing";
import {
  RIDE_DRIVER_REGISTRATION_SLOTS,
  RIDE_DRIVER_DISPLAY_SLOTS,
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  RIDE_DRIVER_SAFETY_VERSION,
  rideDriverRegistrationDraftSchema,
  rideDriverRegistrationCompleteSchema,
  type RideDriverRegistration,
  type RideDriverRegistrationDraft,
  type RideDriverRegistrationComplete,
  type RideDriverRegistrationSlot,
  type RideDriverDisplaySlot,
} from "@hooma/contracts/rides";
import type { ObjectStorage, StoredObject } from "@hooma/storage";
import type {
  RideDriverProfileAccessReader,
  RideDriverProfileRecord,
  RideDriverProfileRepository,
  RideDriverRegistrationRecord,
} from "./ride-driver-profile.repository.js";
import { RideError } from "../domain/ride-error.js";
import type { PlatformAdminAccessPort } from "../../../application/platform-admin-access.port.js";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface RideOfferPhotoSnapshotWriter {
  copy(driverUserId: string, offerId: string, photo: StoredObject): Promise<void>;
}

export class RideDriverProfileService {
  private readonly registrationUploads = new Set<string>();
  constructor(
    private readonly repository: RideDriverProfileRepository,
    private readonly storage: ObjectStorage | null,
    private readonly scope: MediaStorageScope | null,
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
    return this.readStoredPhoto({ userId, photo });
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
    return this.readStoredPhoto({ userId, photo });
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
      record.displayPolicyVersion !== RIDE_DRIVER_DISPLAY_POLICY_VERSION ||
      !record.displayPolicyAcceptedAt ||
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
    const contentType = input.contentType.trim().toLowerCase().split(";")[0] ?? "";
    if (!PHOTO_TYPES.has(contentType)) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_TYPE_INVALID",
        "Choose a JPEG, PNG, or WebP display photo",
      );
    }
    if (!input.body.byteLength || input.body.byteLength > MAX_PHOTO_BYTES) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_TOO_LARGE", "Photo must be 5 MiB or smaller");
    }
    if (!this.storage || !this.scope) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_STORAGE_UNAVAILABLE",
        "Photo storage is unavailable",
      );
    }

    let processed;
    try {
      processed = await processMedia({
        body: input.body,
        contentType: contentType as MediaInputContentType,
        profile: PHOTO_STANDARD,
        requestedVariants: ["master", "card", "thumb"],
        maxInputBytes: MAX_PHOTO_BYTES,
      });
    } catch (error) {
      if (error instanceof MediaProcessingError) {
        throw new RideError(
          "RIDE_DRIVER_PROFILE_PHOTO_TYPE_INVALID",
          "Choose a valid JPEG, PNG, or WebP display photo",
        );
      }
      throw error;
    }
    const mediaId = randomUUID();
    const identity = {
      scope: this.scope,
      namespace: "RIDE_VEHICLE" as const,
      ownerId: userId,
      mediaId,
    };
    const variants = ["master", "card", "thumb"] as const;
    const masterKey = buildMediaObjectKey({ ...identity, variant: "master" });
    await this.repository.preparePhotoUpload(userId, mediaId, masterKey, slot, "DISPLAY", variants);
    let uploadedKeys: string[] = [];
    try {
      const written = await writeMediaVariants({ storage: this.storage, identity, processed });
      uploadedKeys = written.descriptors.map((descriptor) => descriptor.objectKey);
      const byVariant = new Map(
        written.descriptors.map((descriptor) => [descriptor.variant, descriptor]),
      );
      const master = byVariant.get("master");
      if (
        written.descriptors.length !== variants.length ||
        variants.some(
          (variant) =>
            byVariant.get(variant)?.objectKey !== buildMediaObjectKey({ ...identity, variant }),
        ) ||
        !master ||
        master.contentType !== "image/webp"
      ) {
        throw new Error("Unexpected Driver Card display media descriptors");
      }
      const adopted = await this.repository.adoptPhotoUpload({
        userId,
        mediaId,
        objectKey: masterKey,
        sizeBytes: master.sizeBytes,
        slot,
        assetKind: "DISPLAY",
        approvedByUserId: adminUserId,
        displayReviewRevision: reviewRevision,
        variants,
      });
      if (!adopted)
        throw new RideError("RIDE_DRIVER_PROFILE_NOT_FOUND", "Driver profile was removed");
      uploadedKeys = [];
      return { approved: true as const, registration: await this.getRegistration(userId) };
    } catch (error) {
      if (this.storage) {
        for (const key of uploadedKeys) {
          try {
            await this.storage.remove(key);
          } catch {
            // The durable pre-write reconciliation intent remains pending.
          }
        }
      }
      if (error instanceof RideError) throw error;
      if (error instanceof MediaVariantWriteError) {
        throw new RideError(
          "RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED",
          "Display photo upload failed",
        );
      }
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED",
        "Display photo could not be saved",
      );
    }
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
      record.displayPolicyVersion !== RIDE_DRIVER_DISPLAY_POLICY_VERSION ||
      !record.displayPolicyAcceptedAt ||
      !photo ||
      (expectedMediaId !== undefined && photo.mediaId !== expectedMediaId)
    ) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND",
        "Approved display photo not found",
      );
    }
    if (!this.storage || !this.scope) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_STORAGE_UNAVAILABLE",
        "Photo storage is unavailable",
      );
    }
    const expectedKey = buildMediaObjectKey({
      scope: this.scope,
      namespace: "RIDE_VEHICLE",
      ownerId: userId,
      mediaId: photo.mediaId,
      variant,
    });
    try {
      const stored = await this.storage.get(expectedKey);
      if (
        stored.key !== expectedKey ||
        stored.contentType !== "image/webp" ||
        stored.body.byteLength !== stored.sizeBytes ||
        (variant === "card" && stored.sizeBytes > photo.sizeBytes)
      ) {
        throw new Error("Stored Ride Driver Card display descriptor differs");
      }
      return stored;
    } catch {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_UNAVAILABLE", "Display photo is unavailable");
    }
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
    const contentType = input.contentType.trim().toLowerCase().split(";")[0] ?? "";
    if (!PHOTO_TYPES.has(contentType)) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_TYPE_INVALID",
        "Choose a JPEG, PNG, or WebP photo",
      );
    }
    if (!input.body.byteLength || input.body.byteLength > MAX_PHOTO_BYTES) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_TOO_LARGE", "Photo must be 5 MiB or smaller");
    }
    if (!this.storage || !this.scope) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_STORAGE_UNAVAILABLE",
        "Photo storage is unavailable",
      );
    }

    let processed;
    try {
      processed = await processMedia({
        body: input.body,
        contentType: contentType as MediaInputContentType,
        profile: PHOTO_STANDARD,
        requestedVariants: ["master"],
        maxInputBytes: MAX_PHOTO_BYTES,
      });
    } catch (error) {
      if (error instanceof MediaProcessingError) {
        throw new RideError(
          "RIDE_DRIVER_PROFILE_PHOTO_TYPE_INVALID",
          "Choose a valid JPEG, PNG, or WebP photo",
        );
      }
      throw error;
    }
    const variant = processed.variants[0];
    if (
      processed.variants.length !== 1 ||
      variant?.variant !== "master" ||
      variant.contentType !== "image/webp"
    ) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED",
        "Photo could not be processed",
      );
    }

    const mediaId = randomUUID();
    const identity = {
      scope: this.scope,
      namespace: "RIDE_VEHICLE" as const,
      ownerId: userId,
      mediaId,
    };
    const objectKey = buildMediaObjectKey({ ...identity, variant: "master" });
    await this.repository.preparePhotoUpload(userId, mediaId, objectKey, slot);
    let uploadedKey: string | null = null;
    try {
      const written = await writeMediaVariants({ storage: this.storage, identity, processed });
      const stored = written.descriptors[0];
      if (
        written.descriptors.length !== 1 ||
        !stored ||
        stored.objectKey !== objectKey ||
        stored.contentType !== "image/webp"
      ) {
        throw new Error("Unexpected Ride driver profile media descriptor");
      }
      uploadedKey = stored.objectKey;
      const current = await this.repository.adoptPhotoUpload({
        userId,
        mediaId,
        objectKey,
        sizeBytes: stored.sizeBytes,
        ...(slot ? { slot } : {}),
      });
      if (!current)
        throw new RideError("RIDE_DRIVER_PROFILE_NOT_FOUND", "Vehicle profile was removed");
      uploadedKey = null;
      return serializeProfile(current, "/api/v1/rides/driver-profile/photo");
    } catch (error) {
      if (uploadedKey) {
        try {
          await this.storage.remove(uploadedKey);
        } catch {
          // The durable pre-write reconciliation intent remains pending.
        }
      }
      if (error instanceof RideError) throw error;
      if (error instanceof MediaVariantWriteError) {
        throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED", "Photo upload failed");
      }
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED", "Photo could not be saved");
    }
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
    return this.readStoredPhoto(profile);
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
      registration.displayPolicyVersion !== RIDE_DRIVER_DISPLAY_POLICY_VERSION ||
      !registration.displayPolicyAcceptedAt ||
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
      registration.displayPolicyVersion === RIDE_DRIVER_DISPLAY_POLICY_VERSION &&
      registration.displayPolicyAcceptedAt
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
    const photo = await this.readStoredPhoto(profile);
    await this.offerPhotoSnapshotWriter.copy(userId, offerId, photo);
    return { copied: true };
  }

  private async readStoredPhoto(
    profile: Pick<RideDriverProfileRecord, "userId" | "photo">,
  ): Promise<StoredObject> {
    if (!this.storage || !this.scope || !profile.photo) {
      throw new RideError(
        "RIDE_DRIVER_PROFILE_PHOTO_STORAGE_UNAVAILABLE",
        "Photo storage is unavailable",
      );
    }
    const expectedKey = buildMediaObjectKey({
      scope: this.scope,
      namespace: "RIDE_VEHICLE",
      ownerId: profile.userId,
      mediaId: profile.photo.mediaId,
      variant: "master",
    });
    if (profile.photo.objectKey !== expectedKey) {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND", "Vehicle photo not found");
    }
    try {
      const stored = await this.storage.get(expectedKey);
      if (
        stored.key !== expectedKey ||
        stored.contentType !== "image/webp" ||
        stored.sizeBytes !== profile.photo.sizeBytes ||
        stored.body.byteLength !== profile.photo.sizeBytes
      )
        throw new Error("Stored Ride vehicle media descriptor differs");
      return stored;
    } catch {
      throw new RideError("RIDE_DRIVER_PROFILE_PHOTO_UNAVAILABLE", "Vehicle photo is unavailable");
    }
  }

  private async requireAdmin(userId: string): Promise<void> {
    if (!this.platformAdmin) {
      throw new RideError("RIDE_DRIVER_PROFILE_NOT_FOUND", "App Admin review is unavailable");
    }
    await this.platformAdmin.requirePlatformAdmin(userId);
  }
}

function serializeProfile(profile: RideDriverProfileRecord, photoPath: string) {
  return {
    make: profile.vehicleMake,
    model: profile.vehicleModel,
    year: profile.vehicleYear,
    color: profile.vehicleColor,
    photoMediaId: profile.photo?.mediaId ?? null,
    photoUrl: profile.photo ? photoPath : null,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

function serializeRegistration(
  record: RideDriverRegistrationRecord | null,
): RideDriverRegistration {
  return {
    profile: record ? serializeProfile(record.profile, "/api/v1/rides/driver-profile/photo") : null,
    registrationCountry: record?.registrationCountry ?? null,
    registrationPlate: record?.registrationPlate ?? null,
    safetyVersion: record?.safetyAgreementVersion ?? null,
    safetyAcceptedAt: record?.safetyAcceptedAt?.toISOString() ?? null,
    displayPolicyVersion: record?.displayPolicyVersion ?? null,
    displayPolicyAcceptedAt: record?.displayPolicyAcceptedAt?.toISOString() ?? null,
    complete: record !== null && isCompleteRegistration(record),
    photos:
      record?.photos.map(({ slot, mediaId, display }) => ({
        slot,
        mediaId,
        displayApproved: display !== null,
      })) ?? [],
  };
}

function isCompleteRegistration(record: RideDriverRegistrationRecord): boolean {
  return !!(
    record.safetyAcceptedAt &&
    record.safetyAgreementVersion === RIDE_DRIVER_SAFETY_VERSION &&
    record.registrationCountry &&
    record.registrationPlate &&
    record.profile.vehicleYear !== null &&
    record.profile.vehicleColor &&
    RIDE_DRIVER_REGISTRATION_SLOTS.every((slot) =>
      record.photos.some((photo) => photo.slot === slot),
    )
  );
}
