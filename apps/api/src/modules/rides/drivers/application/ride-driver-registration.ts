import {
  RIDE_DRIVER_REGISTRATION_SLOTS,
  RIDE_DRIVER_SAFETY_VERSION,
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  type RideDriverRegistration,
} from "@hooma/contracts/rides";
import type {
  RideDriverProfileRecord,
  RideDriverRegistrationRecord,
} from "./ride-driver-profile.repository.js";

export function serializeProfile(profile: RideDriverProfileRecord, photoPath: string) {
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

export function serializeRegistration(
  record: RideDriverRegistrationRecord | null,
): RideDriverRegistration {
  return {
    profile: record ? serializeProfile(record.profile, "/api/v1/rides/driver-profile/photo") : null,
    registrationCountry: record?.registrationCountry ?? null,
    registrationPlate: record?.registrationPlate ?? null,
    contactPhone: record?.contactPhone ?? null,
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

export function isCompleteRegistration(record: RideDriverRegistrationRecord): boolean {
  return !!(
    record.safetyAcceptedAt &&
    record.safetyAgreementVersion === RIDE_DRIVER_SAFETY_VERSION &&
    record.registrationCountry &&
    record.registrationPlate &&
    record.contactPhone &&
    record.profile.vehicleYear !== null &&
    record.profile.vehicleColor &&
    RIDE_DRIVER_REGISTRATION_SLOTS.every((slot) =>
      record.photos.some((photo) => photo.slot === slot),
    )
  );
}

/** The driver agreed to the current policy on showing their vehicle photos to other members. */
export function hasDisplayConsent(record: RideDriverRegistrationRecord): boolean {
  return !!(
    record.displayPolicyVersion === RIDE_DRIVER_DISPLAY_POLICY_VERSION &&
    record.displayPolicyAcceptedAt
  );
}
