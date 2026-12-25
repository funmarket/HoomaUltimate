import { createHash } from "node:crypto";
import type {
  RideDriverRegistrationDraft,
  RideDriverRegistrationSlot,
} from "@hooma/contracts/rides";

export function driverDisplayReviewRevision(
  registration: { registeredVehicleKey: string; displayPolicyAcceptedAt: Date | null },
  photos: readonly { mediaId: string }[],
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        registration.registeredVehicleKey,
        registration.displayPolicyAcceptedAt,
        photos.map(({ mediaId }) => mediaId).sort(),
      ]),
    )
    .digest("hex");
}

export interface RideDriverProfilePhoto {
  readonly mediaId: string;
  readonly objectKey: string;
  readonly contentType: "image/webp";
  readonly sizeBytes: number;
}

export interface RideDriverProfileRecord {
  readonly userId: string;
  readonly vehicleMake: string;
  readonly vehicleModel: string;
  readonly vehicleYear: number | null;
  readonly vehicleColor: string | null;
  readonly photo: RideDriverProfilePhoto | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface RideDriverRegistrationRecord {
  readonly profile: RideDriverProfileRecord;
  readonly displayReviewRevision: string;
  readonly registrationCountry: string | null;
  readonly registrationPlate: string | null;
  readonly contactPhone: string | null;
  readonly safetyAgreementVersion: string | null;
  readonly safetyAcceptedAt: Date | null;
  readonly displayPolicyVersion: string | null;
  readonly displayPolicyAcceptedAt: Date | null;
  readonly photos: readonly (RideDriverProfilePhoto & {
    slot: RideDriverRegistrationSlot;
    display: {
      readonly mediaId: string;
      readonly objectKey: string;
      readonly sizeBytes: number;
      readonly approvedAt: Date;
      readonly approvedByUserId: string;
    } | null;
  })[];
}

export interface RideDriverProfileRepository {
  getRegistration(userId: string): Promise<RideDriverRegistrationRecord | null>;
  saveRegistration(
    userId: string,
    input: RideDriverRegistrationDraft,
    safetyVersion?: string,
  ): Promise<RideDriverRegistrationRecord>;
  setDisplayPolicyConsent(
    userId: string,
    version: string | null,
  ): Promise<RideDriverRegistrationRecord | null>;

  get(userId: string): Promise<RideDriverProfileRecord | null>;
  saveVehicle(input: {
    readonly userId: string;
    readonly vehicleMake: string;
    readonly vehicleModel: string;
    readonly vehicleYear: number | null;
    readonly vehicleColor: string | null;
  }): Promise<RideDriverProfileRecord>;
  preparePhotoUpload(
    userId: string,
    mediaId: string,
    objectKey: string,
    slot?: RideDriverRegistrationSlot,
    assetKind?: "PROFILE" | "REGISTRATION" | "DISPLAY",
    variants?: readonly ("master" | "card" | "thumb")[],
  ): Promise<void>;
  adoptPhotoUpload(input: {
    readonly userId: string;
    readonly mediaId: string;
    readonly objectKey: string;
    readonly sizeBytes: number;
    readonly slot?: RideDriverRegistrationSlot;
    readonly assetKind?: "PROFILE" | "REGISTRATION" | "DISPLAY";
    readonly approvedByUserId?: string;
    readonly displayReviewRevision?: string;
    readonly variants?: readonly ("master" | "card" | "thumb")[];
  }): Promise<RideDriverProfileRecord | null>;
  deletePhoto(userId: string): Promise<boolean>;
  deleteVehicle(userId: string): Promise<boolean>;
  hasQualifyingDriverActivity(userId: string): Promise<boolean>;
}

export interface RideDriverProfileAccessReader {
  forPublicUsername(username: string): Promise<{
    readonly userId: string;
    readonly showStatus: boolean;
    readonly showVehicle: boolean;
  } | null>;
}
