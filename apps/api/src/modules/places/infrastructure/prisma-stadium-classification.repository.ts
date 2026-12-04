import type {
  StadiumPlaceOption,
  StadiumReviewItem,
  StadiumSubmission,
} from "@hooma/contracts/places";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type { PlaceModerationDecision } from "../application/place.repository.js";
import type {
  StadiumClassificationRepository,
  StadiumReviewOutcome,
  StadiumSubmissionOutcome,
} from "../application/stadium-classification.repository.js";
import { findCanonicalPlaceDuplicate } from "../boundary/canonical-place.persistence.js";

const placeSelection = {
  id: true,
  name: true,
  address: true,
  city: true,
  moderationStatus: true,
  archivedAt: true,
  latitude: true,
  longitude: true,
  phone: true,
  websiteUrl: true,
} satisfies Prisma.PlaceSelect;
type PlaceRow = Prisma.PlaceGetPayload<{ select: typeof placeSelection }>;
const reviewSelection = {
  id: true,
  status: true,
  summary: true,
  reviewedAt: true,
  reviewNote: true,
  createdAt: true,
  place: { select: placeSelection },
} satisfies Prisma.PlaceCapabilityApplicationSelect;

export class PrismaStadiumClassificationRepository implements StadiumClassificationRepository {
  constructor(
    private readonly database: PrismaClient,
    private readonly audit: AuditWriter,
  ) {}

  async searchPlaces(query: string) {
    const literal = query.replace(/[\\_%]/g, "\\$&");
    const textMatch = { contains: literal, mode: "insensitive" } as const;
    const places = await this.database.place.findMany({
      where: {
        OR: [
          { id: query },
          { slug: query },
          { name: textMatch },
          { address: textMatch },
          { city: textMatch },
        ],
      },
      select: placeSelection,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: 30,
    });
    return places.map(stadiumPlaceOption);
  }

  async reviewItems(): Promise<readonly StadiumReviewItem[]> {
    const [pending, history] = await Promise.all([
      this.database.placeCapabilityApplication.findMany({
        where: { kind: "STADIUM", status: "PENDING" },
        select: reviewSelection,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 40,
      }),
      this.database.placeCapabilityApplication.findMany({
        where: { kind: "STADIUM", status: { in: ["APPROVED", "REJECTED"] } },
        select: reviewSelection,
        orderBy: [{ reviewedAt: "desc" }, { id: "desc" }],
        take: 20,
      }),
    ]);
    return Promise.all(
      [...pending, ...history].map(async (row) => ({
        id: row.id,
        place: stadiumPlaceOption(row.place),
        status: row.status,
        evidence: row.summary,
        duplicateWarning:
          row.status === "PENDING" ? await duplicateWarning(this.database, row.place) : null,
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        reviewNote: row.reviewNote,
        createdAt: row.createdAt.toISOString(),
      })),
    );
  }

  submit(actorUserId: string, input: StadiumSubmission): Promise<StadiumSubmissionOutcome> {
    return this.database.$transaction(async (tx) => {
      const place = await lockPlace(tx, input.placeId);
      if (!activePlace(place)) return "PLACE_UNAVAILABLE";
      const approved = await tx.placeCapability.findFirst({
        where: { placeId: place.id, kind: "STADIUM", status: "APPROVED" },
        select: { id: true },
      });
      const pending = await tx.placeCapabilityApplication.findFirst({
        where: { placeId: place.id, kind: "STADIUM", status: "PENDING" },
        select: { id: true },
      });
      if (approved || pending) return "ALREADY_QUEUED_OR_APPROVED";
      const application = await tx.placeCapabilityApplication.create({
        data: {
          placeId: place.id,
          kind: "STADIUM",
          applicantUserId: actorUserId,
          summary: `${input.sourceUrl}\n\n${input.evidence}`,
        },
        select: { id: true },
      });
      await this.audit.writeInTransaction(
        {
          actorUserId,
          action: "STADIUM_CLASSIFICATION_SUBMITTED",
          entityType: "PlaceCapabilityApplication",
          entityId: application.id,
          metadata: { placeId: place.id, kind: "STADIUM" },
        },
        tx,
      );
      return "SUBMITTED";
    });
  }

  review(
    actorUserId: string,
    reviewId: string,
    input: PlaceModerationDecision,
  ): Promise<StadiumReviewOutcome> {
    return this.database.$transaction(async (tx) => {
      const application = await tx.placeCapabilityApplication.findFirst({
        where: { id: reviewId, kind: "STADIUM", status: "PENDING" },
        select: { placeId: true, summary: true },
      });
      if (!application) return "NOT_PENDING";
      const place = await lockPlace(tx, application.placeId);
      if (!place) return "PLACE_UNAVAILABLE";
      const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
      if (status === "APPROVED") {
        if (!activePlace(place)) return "PLACE_UNAVAILABLE";
        if (await duplicateWarning(tx, place)) return "POSSIBLE_DUPLICATE";
      }
      const review = {
        status,
        reviewedByUserId: actorUserId,
        reviewedAt: new Date(),
        reviewNote: input.note ?? null,
      } as const;
      const result = await tx.placeCapabilityApplication.updateMany({
        where: { id: reviewId, kind: "STADIUM", status: "PENDING", placeId: place.id },
        data: review,
      });
      if (result.count !== 1) return "NOT_PENDING";
      if (status === "APPROVED") {
        await tx.placeCapability.create({
          data: { placeId: place.id, kind: "STADIUM", summary: application.summary, ...review },
        });
      }
      await this.audit.writeInTransaction(
        {
          actorUserId,
          action: `STADIUM_CLASSIFICATION_${status}`,
          entityType: "PlaceCapabilityApplication",
          entityId: reviewId,
          metadata: { placeId: place.id, kind: "STADIUM", note: review.reviewNote },
        },
        tx,
      );
      return "REVIEWED";
    });
  }
}

async function lockPlace(tx: Prisma.TransactionClient, placeId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "Place" WHERE id = ${placeId} FOR UPDATE`);
  return tx.place.findUnique({ where: { id: placeId }, select: placeSelection });
}

function activePlace(place: PlaceRow | null): place is PlaceRow {
  return place !== null && place.moderationStatus === "APPROVED" && place.archivedAt === null;
}

function stadiumPlaceOption(place: PlaceRow): StadiumPlaceOption {
  return {
    id: place.id,
    name: place.name,
    address: place.address,
    city: place.city,
    moderationStatus: place.moderationStatus,
    archivedAt: place.archivedAt?.toISOString() ?? null,
    latitude: place.latitude?.toNumber() ?? null,
    longitude: place.longitude?.toNumber() ?? null,
  };
}

async function duplicateWarning(tx: Prisma.TransactionClient, place: PlaceRow) {
  const match = await findCanonicalPlaceDuplicate(
    tx,
    {
      ...place,
      latitude: place.latitude?.toNumber() ?? null,
      longitude: place.longitude?.toNumber() ?? null,
    },
    place.id,
  );
  return match ? { placeId: match.id, matchedBy: match.matchedBy } : null;
}
