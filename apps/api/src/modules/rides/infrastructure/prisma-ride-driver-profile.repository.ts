import {
  RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
  rideDriverProfilePhotoCleanupPayloadSchema,
} from "@hooma/contracts/rides";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  RideDriverProfileRecord,
  RideDriverProfileRepository,
} from "../application/ride-driver-profile.repository.js";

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

  async preparePhotoUpload(userId: string, mediaId: string, objectKey: string): Promise<void> {
    await this.db.outboxEvent.create({
      data: {
        id: mediaId,
        topic: RIDE_DRIVER_PROFILE_PHOTO_RECONCILE_TOPIC,
        aggregateType: "RideDriverProfile",
        aggregateId: userId,
        payload: { userId, mediaId, objectKey },
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
  }

  async adoptPhotoUpload(input: {
    readonly userId: string;
    readonly mediaId: string;
    readonly objectKey: string;
    readonly sizeBytes: number;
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
        payload.objectKey !== input.objectKey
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
      await tx.rideDriverProfile.delete({ where: { userId } });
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
