import { randomUUID } from "node:crypto";
import {
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  RIDE_DRIVER_PASSENGER_POLICY_VERSIONS,
  RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
  RIDE_DRIVER_REGISTRATION_SLOTS,
  RIDE_DRIVER_SAFETY_VERSION,
  type RideDriverRegistrationDraft,
  type RideDriverRegistrationSlot,
  rideDriverProfilePhotoCleanupPayloadSchema,
} from "@hooma/contracts/rides";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../../audit/application/audit-writer.js";
import {
  driverDisplayReviewRevision,
  type RideDriverProfileRecord,
  type RideDriverProfileRepository,
  type RideDriverRegistrationRecord,
} from "../application/ride-driver-profile.repository.js";

import { RideError } from "../../shared/domain/ride-error.js";

const select = Prisma.validator<Prisma.RideDriverProfileSelect>()({
  userId: true,
  vehicleMake: true,
  vehicleModel: true,
  vehicleYear: true,
  vehicleColor: true,
  photoMediaId: true,
  photoObjectKey: true,
  photoContentType: true,
  photoSizeBytes: true,
  createdAt: true,
  updatedAt: true,
});

type Row = Prisma.RideDriverProfileGetPayload<{ select: typeof select }>;

const registrationSelect = {
  ...select,
  registeredVehicleKey: true,
  registrationCountry: true,
  registrationPlate: true,
  contactPhone: true,
  safetyAgreementVersion: true,
  safetyAcceptedAt: true,
  displayPolicyVersion: true,
  displayPolicyAcceptedAt: true,
  registrationPhotos: {
    select: {
      slot: true,
      mediaId: true,
      objectKey: true,
      sizeBytes: true,
      display: {
        select: {
          mediaId: true,
          objectKey: true,
          sizeBytes: true,
          approvedAt: true,
          approvedByUserId: true,
        },
      },
    },
  },
} satisfies Prisma.RideDriverProfileSelect;

function serializeRegistration(
  row: Prisma.RideDriverProfileGetPayload<{ select: typeof registrationSelect }>,
): RideDriverRegistrationRecord {
  return {
    profile: serialize(row),
    displayReviewRevision: driverDisplayReviewRevision(row, row.registrationPhotos),
    registrationCountry: row.registrationCountry,
    registrationPlate: row.registrationPlate,
    contactPhone: row.contactPhone,
    safetyAgreementVersion: row.safetyAgreementVersion,
    safetyAcceptedAt: row.safetyAcceptedAt,
    displayPolicyVersion: row.displayPolicyVersion,
    displayPolicyAcceptedAt: row.displayPolicyAcceptedAt,
    photos: row.registrationPhotos.map(({ display, ...photo }) => ({
      ...photo,
      contentType: "image/webp",
      display,
    })),
  };
}

export class PrismaRideDriverProfileRepository implements RideDriverProfileRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter?: AuditWriter,
  ) {}

  async get(userId: string): Promise<RideDriverProfileRecord | null> {
    const row = await this.db.rideDriverProfile.findUnique({ where: { userId }, select });
    return row ? serialize(row) : null;
  }

  async openRegistration(userId: string): Promise<void> {
    await this.db.rideDriverProfile.createMany({
      data: [{ userId, vehicleMake: "", vehicleModel: "" }],
      skipDuplicates: true,
    });
  }

  async saveVehicle(input: {
    readonly userId: string;
    readonly vehicleMake: string;
    readonly vehicleModel: string;
    readonly vehicleYear: number | null;
    readonly vehicleColor: string | null;
  }): Promise<RideDriverProfileRecord> {
    const { userId, ...vehicle } = input;
    return this.db.$transaction(async (tx) => {
      // Ensure the owner row exists before taking the same lock as registration and media writes.
      await tx.rideDriverProfile.createMany({ data: [input], skipDuplicates: true });
      await lockRegistration(tx, userId);
      const current = await tx.rideDriverProfile.findUniqueOrThrow({
        where: { userId },
        select,
      });
      if (sameVehicle(current, vehicle)) return serialize(current);
      await clearDisplayApprovals(tx, userId);
      return serialize(
        await tx.rideDriverProfile.update({
          where: { userId },
          data: {
            ...vehicle,
            ...resetRegistrationAuthority(),
            registrationCountry: null,
            registrationPlate: null,
          },
          select,
        }),
      );
    });
  }

  async getRegistration(userId: string): Promise<RideDriverRegistrationRecord | null> {
    const row = await this.db.rideDriverProfile.findUnique({
      where: { userId },
      select: registrationSelect,
    });
    return row ? serializeRegistration(row) : null;
  }

  async saveRegistration(
    userId: string,
    input: RideDriverRegistrationDraft,
    safetyVersion?: string,
  ) {
    const vehicle = {
      vehicleMake: input.make,
      vehicleModel: input.model,
      vehicleYear: input.year ?? null,
      vehicleColor: input.color ?? null,
      registrationCountry: input.registrationCountry,
      registrationPlate: input.registrationPlate,
    };
    // Not part of the vehicle's identity: a new number keeps the agreement and the approved photos.
    const contact = input.contactPhone === undefined ? {} : { contactPhone: input.contactPhone };
    return this.db.$transaction(async (tx) => {
      if (!safetyVersion) {
        await tx.rideDriverProfile.createMany({
          data: [{ userId, ...vehicle, ...contact }],
          skipDuplicates: true,
        });
      }
      await lockRegistration(tx, userId);
      const current = await tx.rideDriverProfile.findUnique({
        where: { userId },
        select: registrationSelect,
      });
      const identityChanged =
        current !== null &&
        (!sameVehicle(current, vehicle) ||
          current.registrationCountry !== vehicle.registrationCountry ||
          current.registrationPlate !== vehicle.registrationPlate);
      if (
        safetyVersion &&
        (!current ||
          vehicle.vehicleYear === null ||
          !vehicle.vehicleColor ||
          !vehicle.registrationCountry ||
          !vehicle.registrationPlate ||
          !RIDE_DRIVER_REGISTRATION_SLOTS.every((slot) =>
            current.registrationPhotos.some((photo) => photo.slot === slot),
          ))
      ) {
        throw new RideError(
          "RIDE_DRIVER_REGISTRATION_INCOMPLETE",
          "Complete the vehicle details and all six photos first",
        );
      }
      if (identityChanged) await clearDisplayApprovals(tx, userId);
      return serializeRegistration(
        await tx.rideDriverProfile.update({
          where: { userId },
          data: {
            ...vehicle,
            ...contact,
            ...(identityChanged ? resetRegistrationAuthority() : {}),
            ...(safetyVersion
              ? {
                  safetyAgreementVersion: safetyVersion,
                  safetyAcceptedAt: identityChanged
                    ? new Date()
                    : (current?.safetyAcceptedAt ?? new Date()),
                }
              : {}),
          },
          select: registrationSelect,
        }),
      );
    });
  }

  async setDisplayPolicyConsent(userId: string, version: string | null) {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ userId: string }>>(
        Prisma.sql`SELECT "userId" FROM "RideDriverProfile" WHERE "userId" = ${userId} FOR UPDATE`,
      );
      if (!locked.length) return null;
      const current = await tx.rideDriverProfile.findUniqueOrThrow({
        where: { userId },
        select: registrationSelect,
      });
      if (
        version === RIDE_DRIVER_DISPLAY_POLICY_VERSION &&
        (!current.registrationCountry ||
          !current.contactPhone ||
          !current.registrationPlate ||
          current.vehicleYear === null ||
          !current.vehicleColor ||
          current.safetyAgreementVersion !== RIDE_DRIVER_SAFETY_VERSION ||
          !current.safetyAcceptedAt ||
          !RIDE_DRIVER_REGISTRATION_SLOTS.every((slot) =>
            current.registrationPhotos.some((photo) => photo.slot === slot),
          ))
      ) {
        throw new RideError(
          "RIDE_DRIVER_REGISTRATION_INCOMPLETE",
          "Complete all Driver Card registration details before accepting the display policy",
        );
      }
      return serializeRegistration(
        await tx.rideDriverProfile.update({
          where: { userId },
          data: {
            displayPolicyVersion: version,
            displayPolicyAcceptedAt: version ? new Date() : null,
          },
          select: registrationSelect,
        }),
      );
    });
  }

  async preparePhotoUpload(
    userId: string,
    mediaId: string,
    objectKey: string,
    slot?: RideDriverRegistrationSlot,
    assetKind?: "PROFILE" | "REGISTRATION" | "DISPLAY",
    variants: readonly ("master" | "card" | "thumb")[] = ["master"],
  ): Promise<void> {
    await this.db.outboxEvent.create({
      data: {
        id: mediaId,
        topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
        aggregateType: "RideDriverProfile",
        aggregateId: userId,
        payload: {
          userId,
          mediaId,
          objectKey,
          ...(slot ? { slot } : {}),
          ...(assetKind ? { assetKind } : {}),
          variants: [...variants],
        },
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
  }

  async adoptPhotoUpload(input: {
    readonly userId: string;
    readonly mediaId: string;
    readonly objectKey: string;
    readonly sizeBytes: number;
    readonly slot?: RideDriverRegistrationSlot;
    readonly assetKind?: "PROFILE" | "REGISTRATION" | "DISPLAY";
    readonly approvedByUserId?: string;
    readonly displayReviewRevision?: string;
    readonly variants?: readonly ("master" | "card" | "thumb")[];
  }): Promise<RideDriverProfileRecord | null> {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ userId: string }>>(
        Prisma.sql`SELECT "userId" FROM "RideDriverProfile" WHERE "userId" = ${input.userId} FOR UPDATE`,
      );
      if (!locked.length) return null;

      const now = new Date();
      const intent = await tx.outboxEvent.findUnique({ where: { id: input.mediaId } });
      if (
        !intent ||
        intent.topic !== RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC ||
        intent.aggregateType !== "RideDriverProfile" ||
        intent.aggregateId !== input.userId ||
        intent.status !== "PENDING" ||
        intent.claimedAt !== null ||
        intent.availableAt <= now
      ) {
        throw new Error("Ride driver profile photo upload intent is missing or expired");
      }
      const payload = rideDriverProfilePhotoCleanupPayloadSchema.parse(intent.payload);
      const assetKind = input.assetKind ?? (input.slot ? "REGISTRATION" : "PROFILE");
      if (
        payload.userId !== input.userId ||
        payload.mediaId !== input.mediaId ||
        payload.objectKey !== input.objectKey ||
        payload.slot !== input.slot ||
        (payload.assetKind ?? (payload.slot ? "REGISTRATION" : "PROFILE")) !== assetKind ||
        JSON.stringify(payload.variants ?? ["master"]) !==
          JSON.stringify(input.variants ?? ["master"])
      ) {
        throw new Error("Ride driver profile photo upload intent differs");
      }
      const consumed = await tx.outboxEvent.deleteMany({
        where: {
          id: input.mediaId,
          topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
          aggregateId: input.userId,
          status: "PENDING",
          claimedAt: null,
          availableAt: { gt: now },
        },
      });
      if (consumed.count !== 1) throw new Error("Ride driver profile photo intent was claimed");

      if (assetKind === "DISPLAY") {
        if (!input.slot || !input.approvedByUserId || !input.displayReviewRevision) {
          throw new Error("Ride Driver Card display approval is incomplete");
        }
        const current = await tx.rideDriverProfile.findUniqueOrThrow({
          where: { userId: input.userId },
          select: registrationSelect,
        });
        if (
          !current.displayPolicyVersion ||
          !RIDE_DRIVER_PASSENGER_POLICY_VERSIONS.includes(current.displayPolicyVersion) ||
          !current.displayPolicyAcceptedAt
        ) {
          throw new RideError(
            "RIDE_DRIVER_REGISTRATION_INCOMPLETE",
            "The driver has not accepted the passenger display policy",
          );
        }
        if (
          input.displayReviewRevision !==
          driverDisplayReviewRevision(current, current.registrationPhotos)
        ) {
          throw new RideError(
            "RIDE_DRIVER_DISPLAY_REVIEW_STALE",
            "Registration evidence changed. Refresh the review before approving a display photo.",
          );
        }
        const slotKey = {
          userId: input.userId,
          slot: input.slot as "FRONT" | "REAR" | "LEFT" | "RIGHT" | "FACE",
        };
        const replaced = await tx.rideDriverDisplayPhoto.findUnique({
          where: { userId_slot: slotKey },
        });
        await tx.rideDriverDisplayPhoto.upsert({
          where: { userId_slot: slotKey },
          create: {
            ...slotKey,
            mediaId: input.mediaId,
            objectKey: input.objectKey,
            sizeBytes: input.sizeBytes,
            approvedByUserId: input.approvedByUserId,
          },
          update: {
            mediaId: input.mediaId,
            objectKey: input.objectKey,
            sizeBytes: input.sizeBytes,
            approvedByUserId: input.approvedByUserId,
            approvedAt: new Date(),
          },
        });
        if (!this.auditWriter) throw new Error("Ride Driver Card display audit is not configured");
        await this.auditWriter.writeInTransaction(
          {
            actorUserId: input.approvedByUserId,
            action: "ride.driver_card.display_photo.approved",
            entityType: "RideDriverDisplayPhoto",
            entityId: input.mediaId,
            metadata: { slot: input.slot },
          },
          tx,
        );
        if (replaced) {
          await schedulePhotoCleanup(tx, input.userId, replaced.mediaId, replaced.objectKey, [
            "master",
            "card",
            "thumb",
          ]);
        }
        return serialize(
          await tx.rideDriverProfile.findUniqueOrThrow({ where: { userId: input.userId }, select }),
        );
      }

      if (input.slot) {
        const slotKey = { userId: input.userId, slot: input.slot };
        const photo = {
          mediaId: input.mediaId,
          objectKey: input.objectKey,
          sizeBytes: input.sizeBytes,
        };
        const replaced = await tx.rideDriverRegistrationPhoto.findUnique({
          where: { userId_slot: slotKey },
          include: { display: true },
        });
        await tx.rideDriverRegistrationPhoto.upsert({
          where: { userId_slot: slotKey },
          create: { ...slotKey, ...photo },
          update: photo,
        });
        if (replaced) {
          await schedulePhotoCleanup(tx, input.userId, replaced.mediaId, replaced.objectKey);
          if (replaced.display) {
            await tx.rideDriverDisplayPhoto.delete({
              where: { mediaId: replaced.display.mediaId },
            });
            await schedulePhotoCleanup(
              tx,
              input.userId,
              replaced.display.mediaId,
              replaced.display.objectKey,
              ["master", "card", "thumb"],
            );
          }
        }
        return serialize(
          await tx.rideDriverProfile.findUniqueOrThrow({ where: { userId: input.userId }, select }),
        );
      }

      const existing = await tx.rideDriverProfile.findUnique({
        where: { userId: input.userId },
        select: { photoMediaId: true, photoObjectKey: true },
      });
      const row = await tx.rideDriverProfile.update({
        where: { userId: input.userId },
        data: {
          photoMediaId: input.mediaId,
          photoObjectKey: input.objectKey,
          photoContentType: "image/webp",
          photoSizeBytes: input.sizeBytes,
        },
        select,
      });
      if (existing?.photoMediaId && existing.photoObjectKey) {
        await schedulePhotoCleanup(
          tx,
          input.userId,
          existing.photoMediaId,
          existing.photoObjectKey,
        );
      }
      return serialize(row);
    });
  }

  async deletePhoto(userId: string): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ userId: string }>>(
        Prisma.sql`SELECT "userId" FROM "RideDriverProfile" WHERE "userId" = ${userId} FOR UPDATE`,
      );
      if (!locked.length) return false;
      const current = await tx.rideDriverProfile.findUniqueOrThrow({
        where: { userId },
        select: { photoMediaId: true, photoObjectKey: true },
      });
      if (!current.photoMediaId || !current.photoObjectKey) return false;
      await tx.rideDriverProfile.update({
        where: { userId },
        data: {
          photoMediaId: null,
          photoObjectKey: null,
          photoContentType: null,
          photoSizeBytes: null,
        },
      });
      await schedulePhotoCleanup(tx, userId, current.photoMediaId, current.photoObjectKey);
      return true;
    });
  }

  async deleteVehicle(userId: string): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ userId: string }>>(
        Prisma.sql`SELECT "userId" FROM "RideDriverProfile" WHERE "userId" = ${userId} FOR UPDATE`,
      );
      if (!locked.length) return false;
      const current = await tx.rideDriverProfile.findUnique({
        where: { userId },
        select: { photoMediaId: true, photoObjectKey: true },
      });
      if (!current) return false;
      const privatePhotos = await tx.rideDriverRegistrationPhoto.findMany({
        where: { userId },
        select: { mediaId: true, objectKey: true },
      });
      const displayPhotos = await tx.rideDriverDisplayPhoto.findMany({
        where: { userId },
        select: { mediaId: true, objectKey: true },
      });
      await tx.rideDriverProfile.delete({ where: { userId } });
      for (const photo of privatePhotos)
        await schedulePhotoCleanup(tx, userId, photo.mediaId, photo.objectKey);
      for (const photo of displayPhotos)
        await schedulePhotoCleanup(tx, userId, photo.mediaId, photo.objectKey, [
          "master",
          "card",
          "thumb",
        ]);
      if (current.photoMediaId && current.photoObjectKey) {
        await schedulePhotoCleanup(tx, userId, current.photoMediaId, current.photoObjectKey);
      }
      return true;
    });
  }

  async hasQualifyingDriverActivity(userId: string): Promise<boolean> {
    const [offer, acceptedGlobalResponse] = await Promise.all([
      this.db.rideOffer.findFirst({ where: { driverUserId: userId }, select: { id: true } }),
      this.db.rideRequestDriverResponse.findFirst({
        where: {
          driverUserId: userId,
          status: "ACCEPTED",
          rideRequest: { audienceScope: "GLOBAL" },
        },
        select: { id: true },
      }),
    ]);
    return offer !== null || acceptedGlobalResponse !== null;
  }
}

function sameVehicle(
  current: Pick<Row, "vehicleMake" | "vehicleModel" | "vehicleYear" | "vehicleColor">,
  next: Pick<Row, "vehicleMake" | "vehicleModel" | "vehicleYear" | "vehicleColor">,
): boolean {
  return (
    current.vehicleMake === next.vehicleMake &&
    current.vehicleModel === next.vehicleModel &&
    current.vehicleYear === next.vehicleYear &&
    current.vehicleColor === next.vehicleColor
  );
}

function resetRegistrationAuthority() {
  return {
    registeredVehicleKey: randomUUID(),
    safetyAgreementVersion: null,
    safetyAcceptedAt: null,
    displayPolicyVersion: null,
    displayPolicyAcceptedAt: null,
  };
}

async function lockRegistration(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT "userId" FROM "RideDriverProfile" WHERE "userId" = ${userId} FOR UPDATE`;
}

async function clearDisplayApprovals(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const photos = await tx.rideDriverDisplayPhoto.findMany({
    where: { userId },
    select: { mediaId: true, objectKey: true },
  });
  await tx.rideDriverDisplayPhoto.deleteMany({ where: { userId } });
  for (const photo of photos) {
    await schedulePhotoCleanup(tx, userId, photo.mediaId, photo.objectKey, [
      "master",
      "card",
      "thumb",
    ]);
  }
}

async function schedulePhotoCleanup(
  tx: Prisma.TransactionClient,
  userId: string,
  mediaId: string,
  objectKey: string,
  variants: readonly ("master" | "card" | "thumb")[] = ["master"],
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
      aggregateType: "RideDriverProfile",
      aggregateId: userId,
      payload: { userId, mediaId, objectKey, variants: [...variants] },
      availableAt: new Date(),
    },
  });
}

function serialize(row: Row): RideDriverProfileRecord {
  if (
    row.photoMediaId === null ||
    row.photoObjectKey === null ||
    row.photoContentType === null ||
    row.photoSizeBytes === null
  ) {
    if (
      row.photoMediaId !== null ||
      row.photoObjectKey !== null ||
      row.photoContentType !== null ||
      row.photoSizeBytes !== null
    ) {
      throw new Error("Ride driver profile photo metadata is incomplete");
    }
    return {
      userId: row.userId,
      vehicleMake: row.vehicleMake,
      vehicleModel: row.vehicleModel,
      vehicleYear: row.vehicleYear,
      vehicleColor: row.vehicleColor,
      photo: null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
  if (row.photoContentType !== "image/webp" || row.photoSizeBytes <= 0) {
    throw new Error("Ride driver profile photo metadata is invalid");
  }
  return {
    userId: row.userId,
    vehicleMake: row.vehicleMake,
    vehicleModel: row.vehicleModel,
    vehicleYear: row.vehicleYear,
    vehicleColor: row.vehicleColor,
    photo: {
      mediaId: row.photoMediaId,
      objectKey: row.photoObjectKey,
      contentType: "image/webp",
      sizeBytes: row.photoSizeBytes,
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
