import {
  RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
  RIDE_DRIVER_REGISTRATION_SLOTS,
  type RideDriverRegistrationDraft,
  type RideDriverRegistrationSlot,
  rideDriverProfilePhotoCleanupPayloadSchema,
} from "@hooma/contracts/rides";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  RideDriverProfileRecord,
  RideDriverProfileRepository,
  RideDriverRegistrationRecord,
} from "../application/ride-driver-profile.repository.js";

import { RideError } from "../domain/ride-error.js";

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
  registrationCountry: true,
  registrationPlate: true,
  safetyAgreementVersion: true,
  safetyAcceptedAt: true,
  registrationPhotos: { select: { slot: true, mediaId: true, objectKey: true, sizeBytes: true } },
} satisfies Prisma.RideDriverProfileSelect;

function serializeRegistration(
  row: Prisma.RideDriverProfileGetPayload<{ select: typeof registrationSelect }>,
): RideDriverRegistrationRecord {
  return {
    profile: serialize(row),
    registrationCountry: row.registrationCountry,
    registrationPlate: row.registrationPlate,
    safetyAgreementVersion: row.safetyAgreementVersion,
    safetyAcceptedAt: row.safetyAcceptedAt,
    photos: row.registrationPhotos.map((photo) => ({ ...photo, contentType: "image/webp" })),
  };
}

export class PrismaRideDriverProfileRepository implements RideDriverProfileRepository {
  constructor(private readonly db: PrismaClient) {}

  async get(userId: string): Promise<RideDriverProfileRecord | null> {
    const row = await this.db.rideDriverProfile.findUnique({ where: { userId }, select });
    return row ? serialize(row) : null;
  }

  async saveVehicle(input: {
    readonly userId: string;
    readonly vehicleMake: string;
    readonly vehicleModel: string;
    readonly vehicleYear: number | null;
    readonly vehicleColor: string | null;
  }): Promise<RideDriverProfileRecord> {
    const row = await this.db.rideDriverProfile.upsert({
      where: { userId: input.userId },
      create: { ...input },
      update: {
        vehicleMake: input.vehicleMake,
        vehicleModel: input.vehicleModel,
        vehicleYear: input.vehicleYear,
        vehicleColor: input.vehicleColor,
      },
      select,
    });
    return serialize(row);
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
    if (!safetyVersion) {
      return serializeRegistration(
        await this.db.rideDriverProfile.upsert({
          where: { userId },
          create: { userId, ...vehicle },
          update: vehicle,
          select: registrationSelect,
        }),
      );
    }
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ userId: string }>>(
        Prisma.sql`SELECT "userId" FROM "RideDriverProfile" WHERE "userId" = ${userId} FOR UPDATE`,
      );
      const current = locked.length
        ? await tx.rideDriverProfile.findUnique({ where: { userId }, select: registrationSelect })
        : null;
      if (
        !current ||
        vehicle.vehicleYear === null ||
        !vehicle.vehicleColor ||
        !vehicle.registrationCountry ||
        !vehicle.registrationPlate ||
        !RIDE_DRIVER_REGISTRATION_SLOTS.every((slot) =>
          current.registrationPhotos.some((photo) => photo.slot === slot),
        )
      ) {
        throw new RideError(
          "RIDE_DRIVER_REGISTRATION_INCOMPLETE",
          "Complete the vehicle details and all six photos first",
        );
      }
      return serializeRegistration(
        await tx.rideDriverProfile.update({
          where: { userId },
          data: { ...vehicle, safetyAgreementVersion: safetyVersion, safetyAcceptedAt: new Date() },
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
  ): Promise<void> {
    await this.db.outboxEvent.create({
      data: {
        id: mediaId,
        topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
        aggregateType: "RideDriverProfile",
        aggregateId: userId,
        payload: { userId, mediaId, objectKey, ...(slot ? { slot } : {}) },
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
      if (
        payload.userId !== input.userId ||
        payload.mediaId !== input.mediaId ||
        payload.objectKey !== input.objectKey ||
        payload.slot !== input.slot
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

      if (input.slot) {
        const slotKey = { userId: input.userId, slot: input.slot };
        const photo = {
          mediaId: input.mediaId,
          objectKey: input.objectKey,
          sizeBytes: input.sizeBytes,
        };
        const replaced = await tx.rideDriverRegistrationPhoto.findUnique({
          where: { userId_slot: slotKey },
        });
        await tx.rideDriverRegistrationPhoto.upsert({
          where: { userId_slot: slotKey },
          create: { ...slotKey, ...photo },
          update: photo,
        });
        if (replaced)
          await schedulePhotoCleanup(tx, input.userId, replaced.mediaId, replaced.objectKey);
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
      await tx.rideDriverProfile.delete({ where: { userId } });
      for (const photo of privatePhotos)
        await schedulePhotoCleanup(tx, userId, photo.mediaId, photo.objectKey);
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

async function schedulePhotoCleanup(
  tx: Prisma.TransactionClient,
  userId: string,
  mediaId: string,
  objectKey: string,
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
      aggregateType: "RideDriverProfile",
      aggregateId: userId,
      payload: { userId, mediaId, objectKey },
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
