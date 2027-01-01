import type {
  PitchApplicationInput,
  PitchListingSummaryUpdateInput,
  PitchPlaceSuggestionInput,
  PitchPlaceSuggestionResult,
  PitchRentalCurrency,
  PublicPitch,
} from "@hooma/contracts/pitch";
import { pitchListingDetailsSchema } from "@hooma/contracts/pitch";
import { isCashCurrency } from "@hooma/contracts/money";
import type { CountryCode } from "@hooma/contracts/countries";
import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import { lockActiveVerifiedPlaceOwner } from "../../places/boundary/pitch-owner-authority.persistence.js";
import { lockPitchListingEditor } from "../../places/boundary/place-ownership-lifecycle.persistence.js";
import { pitchDirectorySource } from "@hooma/domain/pitch";
import {
  canonicalPlaceSelect,
  canonicalPlaceSummary,
  groupCanonicalPlaceImages,
  suggestCanonicalPlace,
} from "../../places/boundary/canonical-place.persistence.js";
import { reviewPendingPlace } from "../../places/boundary/place-moderation.persistence.js";
import { enqueuePitchApplicationOutcome } from "./pitch-application-outcome.outbox.js";
import type {
  PendingPitchReview,
  PitchModerationDecision,
  PitchListingSummaryAuthority,
  PitchListingSummaryUpdateOutcome,
  PitchRepository,
  PitchRevisionSubmissionOutcome,
  PitchReviewTarget,
} from "../application/pitch.repository.js";

const pitchSelect = Prisma.validator<Prisma.PlaceCapabilitySelect>()({
  id: true,
  summary: true,
  listingDetails: true,
  pitchResources: {
    where: { archivedAt: null },
    select: {
      id: true,
      name: true,
      format: true,
      surfaceType: true,
      environment: true,
      floodlit: true,
      slotDurationMinutes: true,
      baseRateMinor: true,
      currency: true,
      rateRules: { select: { priceMinor: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  },
  place: {
    select: {
      ...canonicalPlaceSelect,
      ownerships: {
        where: { revokedAt: null },
        select: { id: true },
        take: 1,
      },
    },
  },
});

type PitchRow = Prisma.PlaceCapabilityGetPayload<{
  select: typeof pitchSelect;
}>;
type PlaceImageRow = {
  id: string;
  placeId: string;
  imageUrl: string;
  sortOrder: number;
};

function pitchRentalCurrency(value: string | null): PitchRentalCurrency | null {
  return isCashCurrency(value) ? value : null;
}

function pitchSummary(row: PitchRow, images: readonly PlaceImageRow[] = []): PublicPitch {
  const hasActiveVerifiedOwnership = row.place.ownerships.length > 0;
  const resourceRates = row.pitchResources.flatMap((resource) => {
    const resourceCurrency = pitchRentalCurrency(resource.currency);
    return resource.baseRateMinor === null || resourceCurrency === null
      ? []
      : [
          {
            resourceId: resource.id,
            name: resource.name,
            amountMinor: Math.min(
              resource.baseRateMinor,
              ...resource.rateRules.map((rule) => rule.priceMinor),
            ),
            currency: resourceCurrency,
            format: resource.format,
            surfaceType: resource.surfaceType,
            environment: resource.environment,
            floodlit: resource.floodlit,
            slotDurationMinutes: resource.slotDurationMinutes,
          },
        ];
  });
  const resourceCurrencies = new Set(resourceRates.map((rate) => rate.currency));
  const startingRate =
    resourceRates.length && resourceCurrencies.size === 1
      ? {
          amountMinor: Math.min(...resourceRates.map((rate) => rate.amountMinor)),
          currency: resourceRates[0]!.currency,
        }
      : null;
  return {
    id: row.id,
    directorySource: pitchDirectorySource(row.place.submissionOrigin, hasActiveVerifiedOwnership),
    hasActiveVerifiedOwnership,
    summary: row.summary,
    listingDetails: pitchListingDetailsSchema.safeParse(row.listingDetails).data ?? null,
    resourcePricing: {
      activeResourceCount: row.pitchResources.length,
      rates: resourceRates,
      startingRate,
    },
    place: canonicalPlaceSummary(row.place, images),
  };
}

export class PrismaPitchRepository implements PitchRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async filterApprovedPlaceIds(placeIds: readonly string[]): Promise<readonly string[]> {
    if (placeIds.length === 0) return [];
    const rows = await this.db.placeCapability.findMany({
      where: {
        kind: "PITCH",
        status: "APPROVED",
        placeId: { in: [...placeIds] },
        place: { moderationStatus: "APPROVED", archivedAt: null },
      },
      select: { placeId: true },
    });
    return rows.map((row) => row.placeId);
  }

  async approvedPlaceIdsInCountry(country: CountryCode): Promise<readonly string[]> {
    const rows = await this.db.placeCapability.findMany({
      where: {
        kind: "PITCH",
        status: "APPROVED",
        place: {
          moderationStatus: "APPROVED",
          archivedAt: null,
          countryCode: country,
        },
      },
      select: { placeId: true },
    });
    return rows.map((row) => row.placeId);
  }

  async approvedGeographies(placeIds: readonly string[]) {
    const rows = await this.db.placeCapability.findMany({
      where: {
        placeId: { in: [...placeIds] },
        kind: "PITCH",
        status: "APPROVED",
        place: { moderationStatus: "APPROVED", archivedAt: null },
      },
      select: {
        placeId: true,
        place: { select: { city: true, countryCode: true } },
      },
    });
    return new Map(rows.map(({ placeId, place }) => [placeId, place]));
  }

  async listApproved(submissionOrigin?: PlaceSubmissionOrigin): Promise<readonly PublicPitch[]> {
    const rows = await this.db.placeCapability.findMany({
      where: {
        kind: "PITCH",
        status: "APPROVED",
        place: {
          moderationStatus: "APPROVED",
          archivedAt: null,
          ...(submissionOrigin ? { submissionOrigin } : {}),
        },
      },
      select: pitchSelect,
      orderBy: { updatedAt: "desc" },
    });
    const images = rows.length
      ? await this.db.placeImage.findMany({
          where: { placeId: { in: rows.map((row) => row.place.id) } },
          orderBy: [{ placeId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
        })
      : [];
    const byPlace = groupCanonicalPlaceImages(images);
    return rows.flatMap((row) => {
      return [pitchSummary(row, byPlace.get(row.place.id) ?? [])];
    });
  }

  async getApprovedByPlace(placeId: string): Promise<PublicPitch | null> {
    const row = await this.db.placeCapability.findFirst({
      where: {
        kind: "PITCH",
        placeId,
        status: "APPROVED",
        place: { moderationStatus: "APPROVED", archivedAt: null },
      },
      select: pitchSelect,
    });
    if (!row) return null;
    const images = await this.db.placeImage.findMany({
      where: { placeId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return pitchSummary(row, images);
  }

  async suggestPlace(
    userId: string,
    input: PitchPlaceSuggestionInput,
  ): Promise<PitchPlaceSuggestionResult> {
    return this.db.$transaction(async (tx) => {
      const result = await suggestCanonicalPlace(
        tx,
        userId,
        input.place,
        input.place.submissionOrigin,
        null,
        input.venueLocation ?? null,
        false, // Shared contact details do not establish physical Pitch identity.
      );
      if (result.outcome === "EXISTING") {
        const approvedPitch =
          result.status === "APPROVED" && !result.archivedAt
            ? await tx.placeCapability.findFirst({
                where: { placeId: result.place.id, kind: "PITCH", status: "APPROVED" },
                select: { id: true },
              })
            : null;
        return {
          ...result,
          place: { ...result.place, hasApprovedPitch: approvedPitch !== null },
        };
      }

      await tx.placeCapability.create({
        data: {
          placeId: result.place.id,
          kind: "PITCH",
          status: "PENDING",
          ...(input.listingDetails
            ? { listingDetails: input.listingDetails as Prisma.InputJsonValue }
            : {}),
        },
      });
      return result;
    });
  }

  async getManagementState(placeId: string) {
    const [approved, pending, latestRejected] = await Promise.all([
      this.db.placeCapability.findFirst({
        where: {
          kind: "PITCH",
          placeId,
          status: "APPROVED",
          place: { moderationStatus: "APPROVED", archivedAt: null },
        },
        select: {
          id: true,
          summary: true,
          listingDetails: true,
          reviewedAt: true,
        },
      }),
      this.db.placeCapabilityApplication.findFirst({
        where: { kind: "PITCH", placeId, status: "PENDING" },
        select: {
          id: true,
          summary: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      this.db.placeCapabilityApplication.findFirst({
        where: { kind: "PITCH", placeId, status: "REJECTED" },
        select: {
          id: true,
          summary: true,
          createdAt: true,
          reviewedAt: true,
          reviewNote: true,
        },
        orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      }),
    ]);

    return {
      approvedPitch: approved
        ? {
            id: approved.id,
            summary: approved.summary,
            listingDetails:
              pitchListingDetailsSchema.safeParse(approved.listingDetails).data ?? null,
            approvedAt: approved.reviewedAt?.toISOString() ?? null,
          }
        : null,
      pendingApplication: pending
        ? {
            id: pending.id,
            summary: pending.summary,
            submittedAt: pending.createdAt.toISOString(),
          }
        : null,
      latestRejectedApplication: latestRejected
        ? {
            id: latestRejected.id,
            summary: latestRejected.summary,
            submittedAt: latestRejected.createdAt.toISOString(),
            reviewedAt: latestRejected.reviewedAt?.toISOString() ?? null,
            reviewNote: latestRejected.reviewNote,
          }
        : null,
    };
  }

  async submitRevision(userId: string, placeId: string, input: PitchApplicationInput) {
    return this.db.$transaction<PitchRevisionSubmissionOutcome>(async (tx) => {
      if (!(await lockActiveVerifiedPlaceOwner(tx, placeId, userId))) {
        return { kind: "OWNER_REQUIRED" };
      }

      const approvedPitch = await tx.placeCapability.findFirst({
        where: { placeId, kind: "PITCH", status: "APPROVED" },
        select: { id: true },
      });
      if (approvedPitch) return { kind: "DIRECT_UPDATE_REQUIRED" };

      try {
        const application = await tx.placeCapabilityApplication.create({
          data: {
            placeId,
            applicantUserId: userId,
            kind: "PITCH",
            summary: input.summary,
          },
          select: { id: true, status: true },
        });
        return { kind: "CREATED", ...application };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          return { kind: "PENDING" };
        }
        throw error;
      }
    });
  }

  async updateListingSummary(
    userId: string,
    placeId: string,
    input: PitchListingSummaryUpdateInput,
    authority: PitchListingSummaryAuthority,
  ): Promise<PitchListingSummaryUpdateOutcome> {
    return this.db.$transaction(async (tx): Promise<PitchListingSummaryUpdateOutcome> => {
      const authorized =
        authority === "VERIFIED_OWNER"
          ? await lockActiveVerifiedPlaceOwner(tx, placeId, userId)
          : await lockPitchListingEditor(tx, placeId, userId);
      if (!authorized) {
        return { kind: "EDITOR_REQUIRED" };
      }
      const current = await tx.placeCapability.findFirst({
        where: {
          placeId,
          kind: "PITCH",
          status: "APPROVED",
          place: { moderationStatus: "APPROVED", archivedAt: null },
        },
        select: { id: true, summary: true, listingDetails: true },
      });
      if (!current) return { kind: "APPROVED_PITCH_REQUIRED" };
      const pendingApplications = await tx.placeCapabilityApplication.count({
        where: { placeId, kind: "PITCH", status: "PENDING" },
      });
      if (pendingApplications > 0) return { kind: "REVIEW_PENDING" };

      const updated = await tx.placeCapability.update({
        where: { id: current.id },
        data: {
          summary: input.summary,
          ...(input.listingDetails
            ? {
                listingDetails: input.listingDetails as Prisma.InputJsonValue,
              }
            : {}),
        },
        select: {
          id: true,
          summary: true,
          listingDetails: true,
          reviewedAt: true,
        },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_LISTING_SUMMARY_UPDATED",
          entityType: "PlaceCapability",
          entityId: updated.id,
          metadata: {
            placeId,
            before: {
              summary: current.summary,
              listingDetails: current.listingDetails,
            },
            after: {
              summary: updated.summary,
              listingDetails: updated.listingDetails,
            },
          },
        },
        tx,
      );
      return {
        kind: "UPDATED",
        id: updated.id,
        summary: updated.summary ?? input.summary,
        listingDetails: pitchListingDetailsSchema.safeParse(updated.listingDetails).data ?? null,
        approvedAt: updated.reviewedAt?.toISOString() ?? null,
      };
    });
  }

  async pendingInitialPlaceIds(): Promise<readonly string[]> {
    const rows = await this.db.placeCapability.findMany({
      where: {
        kind: "PITCH",
        status: "PENDING",
        place: { moderationStatus: "PENDING", archivedAt: null },
      },
      select: { placeId: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => row.placeId);
  }

  async pending(): Promise<readonly PendingPitchReview[]> {
    const [initialRows, revisionRows] = await Promise.all([
      this.db.placeCapability.findMany({
        where: {
          kind: "PITCH",
          status: "PENDING",
          place: { moderationStatus: "PENDING", archivedAt: null },
        },
        select: {
          id: true,
          status: true,
          summary: true,
          listingDetails: true,
          createdAt: true,
          reviewedAt: true,
          reviewNote: true,
          place: {
            select: {
              ...canonicalPlaceSelect,
              moderationStatus: true,
              suggestedBy: {
                select: {
                  id: true,
                  presentation: {
                    select: { username: true, displayName: true },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      this.db.placeCapabilityApplication.findMany({
        where: { kind: "PITCH", status: "PENDING" },
        select: {
          id: true,
          status: true,
          summary: true,
          createdAt: true,
          reviewedAt: true,
          reviewNote: true,
          place: { select: canonicalPlaceSelect },
          applicant: {
            select: {
              id: true,
              presentation: { select: { username: true, displayName: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const placeIds = [
      ...initialRows.map((row) => row.place.id),
      ...revisionRows.map((row) => row.place.id),
    ];
    const images = placeIds.length
      ? await this.db.placeImage.findMany({
          where: { placeId: { in: [...new Set(placeIds)] } },
          orderBy: [{ placeId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
        })
      : [];
    const byPlace = groupCanonicalPlaceImages(images);

    const initial: PendingPitchReview[] = initialRows
      .filter((row) => row.place.suggestedBy.presentation)
      .map((row) => ({
        id: row.id,
        target: "INITIAL_SUGGESTION",
        status: row.status,
        placeStatus: row.place.moderationStatus,
        summary: row.summary,
        listingDetails: pitchListingDetailsSchema.safeParse(row.listingDetails).data ?? null,
        createdAt: row.createdAt.toISOString(),
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        reviewNote: row.reviewNote,
        applicant: {
          userId: row.place.suggestedBy.id,
          username: row.place.suggestedBy.presentation!.username,
          displayName: row.place.suggestedBy.presentation!.displayName,
        },
        place: canonicalPlaceSummary(row.place, byPlace.get(row.place.id) ?? []),
      }));

    const revisions: PendingPitchReview[] = revisionRows
      .filter((row) => row.applicant.presentation)
      .map((row) => ({
        id: row.id,
        target: "OWNER_REVISION",
        status: row.status,
        summary: row.summary,
        createdAt: row.createdAt.toISOString(),
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        reviewNote: row.reviewNote,
        applicant: {
          userId: row.applicant.id,
          username: row.applicant.presentation!.username,
          displayName: row.applicant.presentation!.displayName,
        },
        place: canonicalPlaceSummary(row.place, byPlace.get(row.place.id) ?? []),
      }));

    return [...initial, ...revisions].sort((left, right) =>
      left.createdAt.localeCompare(right.createdAt),
    );
  }

  async review(
    actorUserId: string,
    target: PitchReviewTarget,
    reviewId: string,
    input: PitchModerationDecision,
  ) {
    return target === "INITIAL_SUGGESTION"
      ? this.reviewInitialSuggestion(actorUserId, reviewId, input)
      : this.reviewOwnerRevision(actorUserId, reviewId, input);
  }

  private async reviewInitialSuggestion(
    actorUserId: string,
    capabilityId: string,
    input: PitchModerationDecision,
  ) {
    const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    return this.db.$transaction(async (tx) => {
      const pitch = await tx.placeCapability.findFirst({
        where: {
          id: capabilityId,
          kind: "PITCH",
          status: "PENDING",
          place: { moderationStatus: "PENDING", archivedAt: null },
        },
        select: {
          placeId: true,
          place: { select: { suggestedByUserId: true } },
        },
      });
      if (!pitch) return false;

      const reviewedAt = new Date();
      const capabilityResult = await tx.placeCapability.updateMany({
        where: { id: capabilityId, kind: "PITCH", status: "PENDING" },
        data: {
          status,
          reviewedByUserId: actorUserId,
          reviewedAt,
          reviewNote: input.note ?? null,
        },
      });
      if (!capabilityResult.count) return false;

      if (!(await reviewPendingPlace(tx, actorUserId, pitch.placeId, input, reviewedAt))) {
        throw new Error("PITCH_INITIAL_PLACE_STATE_CHANGED");
      }

      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: `PITCH_INITIAL_SUGGESTION_${status}`,
          entityType: "PlaceCapability",
          entityId: capabilityId,
          metadata: {
            placeId: pitch.placeId,
            kind: "PITCH",
            note: input.note ?? null,
          },
        },
        tx,
      );
      await enqueuePitchApplicationOutcome(tx, {
        recipientUserId: pitch.place.suggestedByUserId,
        actorUserId,
        placeId: pitch.placeId,
        target: "INITIAL_SUGGESTION",
        decision: status,
        reviewedAt,
      });
      return true;
    });
  }

  private async reviewOwnerRevision(
    actorUserId: string,
    applicationId: string,
    input: PitchModerationDecision,
  ) {
    const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    return this.db.$transaction(async (tx) => {
      const application = await tx.placeCapabilityApplication.findFirst({
        where: { id: applicationId, kind: "PITCH", status: "PENDING" },
        select: {
          placeId: true,
          applicantUserId: true,
          summary: true,
        },
      });
      if (!application) return false;

      const reviewedAt = new Date();
      const result = await tx.placeCapabilityApplication.updateMany({
        where: { id: applicationId, kind: "PITCH", status: "PENDING" },
        data: {
          status,
          reviewedByUserId: actorUserId,
          reviewedAt,
          reviewNote: input.note ?? null,
        },
      });
      if (!result.count) return false;

      if (status === "APPROVED") {
        await tx.placeCapability.upsert({
          where: {
            placeId_kind: { placeId: application.placeId, kind: "PITCH" },
          },
          create: {
            placeId: application.placeId,
            kind: "PITCH",
            status: "APPROVED",
            summary: application.summary,
            reviewedByUserId: actorUserId,
            reviewedAt,
            reviewNote: input.note ?? null,
          },
          update: {
            status: "APPROVED",
            summary: application.summary,
            reviewedByUserId: actorUserId,
            reviewedAt,
            reviewNote: input.note ?? null,
          },
        });
      }

      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: `PITCH_APPLICATION_${status}`,
          entityType: "PlaceCapabilityApplication",
          entityId: applicationId,
          metadata: {
            placeId: application.placeId,
            kind: "PITCH",
            note: input.note ?? null,
          },
        },
        tx,
      );
      await enqueuePitchApplicationOutcome(tx, {
        recipientUserId: application.applicantUserId,
        actorUserId,
        placeId: application.placeId,
        target: "OWNER_REVISION",
        decision: status,
        reviewedAt,
      });
      return true;
    });
  }
}
