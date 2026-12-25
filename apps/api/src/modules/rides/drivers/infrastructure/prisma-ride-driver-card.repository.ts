import {
  RIDE_DRIVER_DISPLAY_POLICY_VERSION,
  RIDE_DRIVER_DISPLAY_SLOTS,
  RIDE_DRIVER_PASSENGER_POLICY_VERSIONS,
  RIDE_DRIVER_SAFETY_VERSION,
  type RideDriverCardContext,
  type RideDriverReportCategory,
} from "@hooma/contracts/rides";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../../audit/application/audit-writer.js";
import type {
  RideDriverAdminReportRecord,
  RideDriverCardContent,
  RideDriverCardRecord,
  RideDriverCardRepository,
  RideDriverCardStatistics,
  RideDriverDisplayReviewRecord,
} from "../application/ride-driver-card.repository.js";
import { driverCardPhotos } from "../domain/card-photos.js";
import { completionRate } from "../domain/completion-rate.js";
import { driverDisplayReviewRevision } from "../application/ride-driver-profile.repository.js";
import { isAcceptedParticipationLive } from "../../shared/domain/ride-policy.js";
import { isSelectedResponseLive } from "@hooma/domain/rides";

const registrationSelect = {
  registeredVehicleKey: true,
  vehicleMake: true,
  vehicleModel: true,
  vehicleYear: true,
  vehicleColor: true,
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
      display: { select: { mediaId: true } },
    },
  },
} as const;

type RegistrationRow = {
  readonly registeredVehicleKey: string;
  readonly vehicleMake: string;
  readonly vehicleModel: string;
  readonly vehicleYear: number | null;
  readonly vehicleColor: string | null;
  readonly registrationCountry: string | null;
  readonly registrationPlate: string | null;
  readonly contactPhone: string | null;
  readonly safetyAgreementVersion: string | null;
  readonly safetyAcceptedAt: Date | null;
  readonly displayPolicyVersion: string | null;
  readonly displayPolicyAcceptedAt: Date | null;
  readonly registrationPhotos: readonly {
    readonly slot: string;
    readonly mediaId: string;
    readonly display: { readonly mediaId: string } | null;
  }[];
};

function isCompleteRegistration(row: RegistrationRow | null): row is RegistrationRow {
  return !!(
    row &&
    row.registrationCountry &&
    row.registrationPlate &&
    row.contactPhone &&
    row.vehicleYear !== null &&
    row.vehicleColor &&
    row.safetyAgreementVersion === RIDE_DRIVER_SAFETY_VERSION &&
    row.safetyAcceptedAt &&
    ["FRONT", "REAR", "LEFT", "RIGHT", "PLATE", "FACE"].every((slot) =>
      row.registrationPhotos.some((photo) => photo.slot === slot),
    )
  );
}

/** The driver agreed that the passengers they accept see the card. */
function displayConsent(row: RegistrationRow | null): boolean {
  return !!(
    row?.displayPolicyVersion &&
    RIDE_DRIVER_PASSENGER_POLICY_VERSIONS.includes(row.displayPolicyVersion) &&
    row.displayPolicyAcceptedAt
  );
}

function registeredVehicle(row: RegistrationRow) {
  return {
    source: "REGISTERED" as const,
    make: row.vehicleMake,
    model: row.vehicleModel,
    year: row.vehicleYear,
    color: row.vehicleColor,
  };
}

function cardPhotos(row: RegistrationRow | null, consented: boolean) {
  if (!consented || !isCompleteRegistration(row)) return [];
  return driverCardPhotos(row.registrationPhotos);
}

export class PrismaRideDriverCardRepository implements RideDriverCardRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async authorizedCard(
    viewerUserId: string,
    context: RideDriverCardContext,
  ): Promise<RideDriverCardRecord | null> {
    let driverUserId: string;
    let completedCommitment: boolean;
    let canWhistle: boolean;
    let rideVehicle: {
      readonly registeredVehicleKey: string | null;
      readonly vehicleMake: string | null;
      readonly vehicleModel: string | null;
      readonly vehicleYear: number | null;
      readonly vehicleColor: string | null;
    } | null = null;
    let hasReported = false;

    if (context.kind === "OFFER_PARTICIPATION") {
      const participation = await this.db.rideParticipation.findFirst({
        where: {
          id: context.participationId,
          passengerUserId: viewerUserId,
          status: { in: ["ACCEPTED", "COMPLETED"] },
        },
        select: {
          id: true,
          passengerUserId: true,
          status: true,
          attemptNumber: true,
          completedAt: true,
          rideOffer: {
            select: {
              driverUserId: true,
              status: true,
              registeredVehicleKey: true,
              vehicleMake: true,
              vehicleModel: true,
              vehicleYear: true,
              vehicleColor: true,
            },
          },
        },
      });
      if (!participation) return null;
      driverUserId = participation.rideOffer.driverUserId;
      completedCommitment =
        participation.status === "COMPLETED" && participation.completedAt !== null;
      canWhistle = isAcceptedParticipationLive({
        participationStatus: participation.status,
        offerStatus: participation.rideOffer.status,
      });
      rideVehicle = {
        registeredVehicleKey: participation.rideOffer.registeredVehicleKey,
        vehicleMake: participation.rideOffer.vehicleMake,
        vehicleModel: participation.rideOffer.vehicleModel,
        vehicleYear: participation.rideOffer.vehicleYear,
        vehicleColor: participation.rideOffer.vehicleColor,
      };
      hasReported =
        (await this.db.rideDriverReport.findFirst({
          where: {
            reporterUserId: viewerUserId,
            rideParticipationId: participation.id,
            participationAttemptNumber: participation.attemptNumber,
          },
          select: { id: true },
        })) !== null;
    } else {
      const response = await this.db.rideRequestDriverResponse.findFirst({
        where: {
          id: context.responseId,
          driverUserId: { not: viewerUserId },
          status: "ACCEPTED",
          rideRequest: {
            requesterUserId: viewerUserId,
            status: { in: ["MATCHED", "COMPLETED"] },
          },
        },
        select: {
          id: true,
          driverUserId: true,
          status: true,
          rideRequest: { select: { status: true } },
        },
      });
      if (!response) return null;
      driverUserId = response.driverUserId;
      completedCommitment = response.rideRequest.status === "COMPLETED";
      canWhistle = isSelectedResponseLive({
        responseStatus: response.status,
        requestStatus: response.rideRequest.status,
      });
      hasReported =
        (await this.db.rideDriverReport.findFirst({
          where: { reporterUserId: viewerUserId, rideRequestDriverResponseId: response.id },
          select: { id: true },
        })) !== null;
    }

    const registration = await this.db.rideDriverProfile.findUnique({
      where: { userId: driverUserId },
      select: registrationSelect,
    });
    const complete = isCompleteRegistration(registration);
    const sameVehicle =
      context.kind !== "OFFER_PARTICIPATION" ||
      (rideVehicle !== null &&
        registration !== null &&
        rideVehicle.registeredVehicleKey !== null &&
        rideVehicle.registeredVehicleKey === registration.registeredVehicleKey &&
        rideVehicle.vehicleMake === registration.vehicleMake &&
        rideVehicle.vehicleModel === registration.vehicleModel &&
        rideVehicle.vehicleYear === registration.vehicleYear &&
        rideVehicle.vehicleColor === registration.vehicleColor);
    const consented = complete && sameVehicle && displayConsent(registration);
    const vehicle =
      context.kind === "OFFER_PARTICIPATION"
        ? {
            source:
              rideVehicle && (rideVehicle.vehicleMake || rideVehicle.vehicleModel)
                ? ("OFFER_SNAPSHOT" as const)
                : ("UNAVAILABLE" as const),
            make: rideVehicle?.vehicleMake ?? null,
            model: rideVehicle?.vehicleModel ?? null,
            year: rideVehicle?.vehicleYear ?? null,
            color: rideVehicle?.vehicleColor ?? null,
          }
        : registration
          ? registeredVehicle(registration)
          : { source: "UNAVAILABLE" as const, make: null, model: null, year: null, color: null };

    return {
      context,
      driverUserId,
      completedCommitment,
      canWhistle,
      hasReported,
      registrationComplete: complete && sameVehicle,
      displayPolicyAccepted: consented,
      registrationPlate: consented ? (registration?.registrationPlate ?? null) : null,
      vehicle:
        consented || vehicle.source === "OFFER_SNAPSHOT"
          ? vehicle
          : { source: "UNAVAILABLE", make: null, model: null, year: null, color: null },
      displayPhotos: cardPhotos(registration, consented),
    };
  }

  async profileCard(driverUserId: string): Promise<RideDriverCardContent | null> {
    const registration = await this.db.rideDriverProfile.findUnique({
      where: { userId: driverUserId },
      select: registrationSelect,
    });
    if (
      !isCompleteRegistration(registration) ||
      registration.displayPolicyVersion !== RIDE_DRIVER_DISPLAY_POLICY_VERSION ||
      !registration.displayPolicyAcceptedAt
    )
      return null;
    return {
      driverUserId,
      registrationComplete: true,
      displayPolicyAccepted: true,
      registrationPlate: registration.registrationPlate,
      vehicle: registeredVehicle(registration),
      displayPhotos: cardPhotos(registration, true),
    };
  }

  async statistics(driverUserId: string): Promise<RideDriverCardStatistics> {
    const [aggregate] = await this.db.$queryRaw<
      Array<{
        completedRides: bigint;
        cancelledByDriver: bigint;
        returningPassengers: bigint;
        boardedRideCount: bigint;
      }>
    >(Prisma.sql`
      WITH boarded_driver_rides AS (
        SELECT 'O:' || participation."rideOfferId" AS "rideKey", participation."passengerUserId" AS "passengerUserId"
        FROM "RideParticipation" participation
        JOIN "RideOffer" offer ON offer."id" = participation."rideOfferId"
        WHERE offer."driverUserId" = ${driverUserId}
          AND participation."status" = 'COMPLETED'
          AND participation."completedAt" IS NOT NULL
          AND (participation."driverConfirmedPickupAt" IS NOT NULL OR participation."passengerConfirmedPickupAt" IS NOT NULL)
        UNION
        SELECT 'R:' || request."id" AS "rideKey", request."requesterUserId" AS "passengerUserId"
        FROM "RideRequestDriverResponse" response
        JOIN "RideRequest" request ON request."id" = response."rideRequestId"
        WHERE response."driverUserId" = ${driverUserId}
          AND response."status" = 'ACCEPTED'
          AND request."status" = 'COMPLETED'
          AND (response."driverConfirmedPickupAt" IS NOT NULL OR response."passengerConfirmedPickupAt" IS NOT NULL)
      ), repeat_passengers AS (
        SELECT "passengerUserId"
        FROM boarded_driver_rides
        GROUP BY "passengerUserId"
        HAVING COUNT(DISTINCT "rideKey") > 1
      )
      SELECT
        ((SELECT COUNT(*) FROM "RideOffer" WHERE "driverUserId" = ${driverUserId} AND "status" = 'COMPLETED' AND "completedAt" IS NOT NULL)
          +
         (SELECT COUNT(*) FROM "RideRequestDriverResponse" response
          JOIN "RideRequest" request ON request."id" = response."rideRequestId"
          WHERE response."driverUserId" = ${driverUserId} AND response."status" = 'ACCEPTED' AND request."status" = 'COMPLETED'))::bigint AS "completedRides",
        (SELECT COUNT(*) FROM "RideOffer" offer
          WHERE offer."driverUserId" = ${driverUserId} AND offer."status" = 'CANCELLED'
            AND EXISTS (SELECT 1 FROM "RideParticipation" seat WHERE seat."rideOfferId" = offer."id"
              AND seat."status" = 'CANCELLED' AND seat."cancelReason" = 'DRIVER' AND seat."respondedAt" IS NOT NULL))::bigint AS "cancelledByDriver",
        (SELECT COUNT(*) FROM repeat_passengers)::bigint AS "returningPassengers",
        (SELECT COUNT(*) FROM boarded_driver_rides)::bigint AS "boardedRideCount"
    `);
    const boardedRideCount = Number(aggregate?.boardedRideCount ?? 0n);
    const completedRides = Number(aggregate?.completedRides ?? 0n);
    return {
      completedRides,
      completionRate: completionRate(completedRides, Number(aggregate?.cancelledByDriver ?? 0n)),
      confirmedReturningPassengers:
        boardedRideCount > 0 ? Number(aggregate?.returningPassengers ?? 0n) : null,
    };
  }

  async submitReport(input: {
    readonly reporterUserId: string;
    readonly context: RideDriverCardContext;
    readonly category: RideDriverReportCategory;
    readonly description: string;
  }): Promise<"SUBMITTED" | "ALREADY_SUBMITTED" | null> {
    try {
      return await this.db.$transaction(async (tx) => {
        if (input.context.kind === "OFFER_PARTICIPATION") {
          await tx.$queryRaw(Prisma.sql`
            SELECT "id" FROM "RideParticipation"
            WHERE "id" = ${input.context.participationId}
            FOR UPDATE
          `);
          const commitment = await tx.rideParticipation.findFirst({
            where: {
              id: input.context.participationId,
              passengerUserId: input.reporterUserId,
              status: "COMPLETED",
              completedAt: { not: null },
            },
            select: {
              id: true,
              attemptNumber: true,
              rideOffer: { select: { driverUserId: true } },
            },
          });
          if (!commitment) return null;
          const existing = await tx.rideDriverReport.findFirst({
            where: {
              reporterUserId: input.reporterUserId,
              rideParticipationId: commitment.id,
              participationAttemptNumber: commitment.attemptNumber,
            },
            select: { id: true },
          });
          if (existing) return "ALREADY_SUBMITTED";
          await tx.rideDriverReport.create({
            data: {
              reporterUserId: input.reporterUserId,
              driverUserId: commitment.rideOffer.driverUserId,
              rideParticipationId: commitment.id,
              participationAttemptNumber: commitment.attemptNumber,
              category: input.category,
              description: input.description,
            },
          });
          return "SUBMITTED";
        }

        await tx.$queryRaw(Prisma.sql`
          SELECT "id" FROM "RideRequest"
          WHERE "id" = (SELECT "rideRequestId" FROM "RideRequestDriverResponse" WHERE "id" = ${input.context.responseId})
          FOR UPDATE
        `);
        const response = await tx.rideRequestDriverResponse.findFirst({
          where: {
            id: input.context.responseId,
            status: "ACCEPTED",
            rideRequest: { requesterUserId: input.reporterUserId, status: "COMPLETED" },
          },
          select: { id: true, driverUserId: true },
        });
        if (!response) return null;
        const existing = await tx.rideDriverReport.findFirst({
          where: {
            reporterUserId: input.reporterUserId,
            rideRequestDriverResponseId: response.id,
          },
          select: { id: true },
        });
        if (existing) return "ALREADY_SUBMITTED";
        await tx.rideDriverReport.create({
          data: {
            reporterUserId: input.reporterUserId,
            driverUserId: response.driverUserId,
            rideRequestDriverResponseId: response.id,
            category: input.category,
            description: input.description,
          },
        });
        return "SUBMITTED";
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return "ALREADY_SUBMITTED";
      }
      throw error;
    }
  }

  async listPendingReports(cursor: string | null, limit: number) {
    const rows = await this.db.rideDriverReport.findMany({
      where: { status: "SUBMITTED" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        reporterUserId: true,
        driverUserId: true,
        category: true,
        description: true,
        createdAt: true,
        rideParticipationId: true,
        rideRequestDriverResponseId: true,
      },
    });
    const items: RideDriverAdminReportRecord[] = rows.slice(0, limit).map((row) => {
      if (row.rideParticipationId) {
        return {
          id: row.id,
          reporterUserId: row.reporterUserId,
          driverUserId: row.driverUserId,
          category: row.category,
          description: row.description,
          createdAt: row.createdAt,
          context: {
            type: "OFFER_PARTICIPATION",
            id: row.rideParticipationId,
            rideLabel: "Ride Offer",
          },
        };
      }
      return {
        id: row.id,
        reporterUserId: row.reporterUserId,
        driverUserId: row.driverUserId,
        category: row.category,
        description: row.description,
        createdAt: row.createdAt,
        context: {
          type: "REQUEST_RESPONSE",
          id: row.rideRequestDriverResponseId ?? "",
          rideLabel: "Pick Me Up Request",
        },
      };
    });
    return {
      items,
      nextCursor: rows.length > limit ? (rows[limit - 1]?.id ?? null) : null,
    };
  }

  async markReportReviewed(input: { readonly reviewerUserId: string; readonly reportId: string }) {
    return this.db.$transaction(async (tx) => {
      const result = await tx.rideDriverReport.updateMany({
        where: { id: input.reportId, status: "SUBMITTED" },
        data: {
          status: "REVIEWED",
          reviewedAt: new Date(),
          reviewedByUserId: input.reviewerUserId,
        },
      });
      if (result.count !== 1) return false;
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: input.reviewerUserId,
          action: "ride.driver_report.reviewed",
          entityType: "RideDriverReport",
          entityId: input.reportId,
          metadata: { disposition: "REVIEWED" },
        },
        tx,
      );
      return true;
    });
  }

  async listDisplayReviewQueue(cursor: string | null, limit: number) {
    const rows = await this.db.rideDriverProfile.findMany({
      where: {
        displayPolicyVersion: { in: [...RIDE_DRIVER_PASSENGER_POLICY_VERSIONS] },
        displayPolicyAcceptedAt: { not: null },
        safetyAgreementVersion: RIDE_DRIVER_SAFETY_VERSION,
        safetyAcceptedAt: { not: null },
        registrationCountry: { not: null },
        registrationPlate: { not: null },
        contactPhone: { not: null },
        vehicleYear: { not: null },
        vehicleColor: { not: null },
        AND: [
          ...(["FRONT", "REAR", "LEFT", "RIGHT", "PLATE", "FACE"] as const).map((slot) => ({
            registrationPhotos: { some: { slot } },
          })),
          {
            registrationPhotos: {
              some: {
                slot: { in: [...RIDE_DRIVER_DISPLAY_SLOTS] },
                display: { is: null },
              },
            },
          },
        ],
      },
      orderBy: { userId: "asc" },
      take: limit + 1,
      ...(cursor ? { cursor: { userId: cursor }, skip: 1 } : {}),
      select: {
        userId: true,
        vehicleMake: true,
        vehicleModel: true,
        vehicleYear: true,
        vehicleColor: true,
        registrationCountry: true,
        registrationPlate: true,
        registeredVehicleKey: true,
        displayPolicyAcceptedAt: true,
        registrationPhotos: {
          select: {
            slot: true,
            mediaId: true,
            display: { select: { mediaId: true } },
          },
        },
      },
    });
    const items: RideDriverDisplayReviewRecord[] = rows.slice(0, limit).map((row) => ({
      userId: row.userId,
      registrationPlate: row.registrationPlate ?? "",
      reviewRevision: driverDisplayReviewRevision(row, row.registrationPhotos),
      registrationCountry: row.registrationCountry ?? "",
      vehicle: {
        make: row.vehicleMake,
        model: row.vehicleModel,
        year: row.vehicleYear ?? 0,
        color: row.vehicleColor ?? "",
      },
      evidence: row.registrationPhotos.map((photo) => ({
        slot: photo.slot,
        approved: photo.display !== null,
      })),
    }));
    return {
      items,
      nextCursor: rows.length > limit ? (rows[limit - 1]?.userId ?? null) : null,
    };
  }
}
