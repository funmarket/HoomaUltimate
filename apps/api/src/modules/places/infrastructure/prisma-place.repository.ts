import {
  geographicBoundsFilter,
  type GeographicNearbyQuery,
} from "@hooma/contracts/geolocation/nearby";
import {
  PLACE_IMAGE_RECONCILE_TOPIC,
  PLACE_OWNER_IMAGE_LIMIT,
  PLACE_VENUE_OWNER_IMAGE_LIMIT,
  placeImageObjectKey,
  placeManagedImagePath,
} from "@hooma/contracts/places";
import type {
  ManagedPlaceSummary,
  MyPlacesPageResult,
  PlaceModerationStatus,
  PlaceSubmissionOrigin,
  PlaceOwnershipClaimInput,
  PlaceOwnershipReviewQueueItem,
  PlaceReviewQueueItem,
  PlaceSuggestionInput,
  PlaceSuggestionResult,
  PlaceUpdateInput,
  PlaceVenueLocation,
  PlaceVenueLocationUpdateInput,
  PublicPlaceImage,
  PublicPlaceSummary,
} from "@hooma/contracts/places";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type {
  PlaceImageRecord,
  PlaceModerationDecision,
  PlaceRepository,
} from "../application/place.repository.js";
import {
  canonicalPlaceSelect,
  canonicalPlaceSummary,
  findCanonicalPlaceDuplicate,
  groupCanonicalPlaceImages,
  lockCanonicalPlaceIdentity,
  suggestCanonicalPlace,
} from "../boundary/canonical-place.persistence.js";
import { AppError } from "../../../http/errors/app-error.js";
import { PlaceMediaError } from "../domain/place-media-error.js";
import { lockActiveVerifiedPlaceOwner } from "../boundary/pitch-owner-authority.persistence.js";
import type { PlaceReservationGuard } from "../boundary/place-reservation-guard.js";
import {
  lockApprovedPlaceOwnershipLifecycle,
  lockPitchListingEditor,
} from "../boundary/place-ownership-lifecycle.persistence.js";

type PlaceIdentityInput = Pick<
  PlaceSuggestionInput,
  "name" | "address" | "phone" | "websiteUrl" | "latitude" | "longitude"
>;

function menuCreate(input: PlaceSuggestionInput["menuItems"]) {
  return input.map((item, index) => ({
    name: item.name,
    price: new Prisma.Decimal(item.price),
    currency: item.currency.toUpperCase(),
    sortOrder: index,
  }));
}

function activeReservationsError(action: string): AppError {
  return new AppError(
    409,
    "PLACE_ACTIVE_RESERVATIONS",
    `Cannot ${action} while reservations have not ended. Cancel or complete them first.`,
  );
}

/** Bounding-box candidates read before the true-radius trim; bounds the read, not the result. */
const PUBLIC_NEARBY_CANDIDATE_LIMIT = 300;

const publicPlacesWhere = {
  moderationStatus: "APPROVED",
  archivedAt: null,
  discoveries: { some: { kind: "WATCH_SPOT" } },
} satisfies Prisma.PlaceWhereInput;

const MY_PLACES_PAGE_SIZE = 30;

function canManagePlaceFacts(
  place: { suggestedByUserId: string; moderationStatus: PlaceModerationStatus },
  userId: string,
  verifiedOwner: boolean,
) {
  return (
    verifiedOwner || (place.suggestedByUserId === userId && place.moderationStatus === "PENDING")
  );
}

function canEditPitchListingFacts(
  place: {
    suggestedByUserId: string;
    submissionOrigin: PlaceSubmissionOrigin | null;
    ownerships: readonly { userId: string }[];
  },
  userId: string,
) {
  if (place.ownerships.some((ownership) => ownership.userId === userId)) return true;
  if (place.ownerships.length) return false;
  return (
    place.suggestedByUserId === userId &&
    (place.submissionOrigin === "OWNER" || place.submissionOrigin === "FANHUB")
  );
}

export class PrismaPlaceRepository implements PlaceRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
    private readonly reservations: PlaceReservationGuard,
  ) {}

  async listMine(userId: string, after?: string): Promise<MyPlacesPageResult> {
    const rows = await this.db.place.findMany({
      where: {
        archivedAt: null,
        OR: [{ suggestedByUserId: userId }, { ownerships: { some: { userId, revokedAt: null } } }],
        ...(after ? { id: { gt: after } } : {}),
      },
      select: {
        id: true,
        name: true,
        city: true,
        houma: true,
        countryCode: true,
        venueRegistration: true,
        suggestedByUserId: true,
        submissionOrigin: true,
        moderationStatus: true,
        ownerships: { where: { revokedAt: null }, select: { userId: true } },
        capabilities: { where: { kind: "PITCH" }, select: { status: true }, take: 1 },
        applications: {
          where: { kind: "PITCH", applicantUserId: userId },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { status: true },
          take: 1,
        },
      },
      orderBy: { id: "asc" },
      take: MY_PLACES_PAGE_SIZE + 1,
    });
    const items = rows.slice(0, MY_PLACES_PAGE_SIZE).map((place) => {
      const verifiedOwner = place.ownerships.some((ownership) => ownership.userId === userId);
      const pitchStatus = place.capabilities[0]?.status ?? place.applications[0]?.status ?? null;
      return {
        id: place.id,
        name: place.name,
        city: place.city,
        houma: place.houma,
        countryCode: place.countryCode,
        ...(place.venueRegistration ? { venueRegistration: true } : {}),
        moderationStatus: place.moderationStatus,
        submissionOrigin: place.submissionOrigin,
        pitchStatus,
        submittedByMe: place.suggestedByUserId === userId,
        verifiedOwner,
        canManagePlace: canManagePlaceFacts(place, userId, verifiedOwner),
        canEditPitchListing:
          place.moderationStatus === "APPROVED" &&
          place.capabilities[0]?.status === "APPROVED" &&
          canEditPitchListingFacts(place, userId),
      };
    });
    return { items, nextCursor: rows.length > MY_PLACES_PAGE_SIZE ? items.at(-1)!.id : null };
  }

  async listPublic(nearby?: GeographicNearbyQuery): Promise<readonly PublicPlaceSummary[]> {
    const where: Prisma.PlaceWhereInput = {
      ...publicPlacesWhere,
      ...(nearby ? geographicBoundsFilter(nearby, nearby.radiusKm) : {}),
    };
    const places = await this.db.place.findMany({
      where,
      select: {
        ...canonicalPlaceSelect,
        ownerships: { where: { revokedAt: null }, select: { id: true }, take: 1 },
      },
      orderBy: [{ city: "asc" }, { name: "asc" }],
      ...(nearby ? { take: PUBLIC_NEARBY_CANDIDATE_LIMIT } : {}),
    });
    const images = places.length
      ? await this.db.placeImage.findMany({
          where: { placeId: { in: places.map((place) => place.id) } },
          orderBy: [{ placeId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
        })
      : [];
    const byPlace = groupCanonicalPlaceImages(images);
    return places.map((place) => ({
      ...canonicalPlaceSummary(place, byPlace.get(place.id) ?? []),
      hasActiveVerifiedOwnership: place.ownerships.length > 0,
    }));
  }

  async listHomePlaces(limit: number) {
    const places = await this.db.place.findMany({
      where: publicPlacesWhere,
      select: {
        ...canonicalPlaceSelect,
        createdAt: true,
        images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: 1 },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: limit,
    });
    return places.map((row) => ({
      place: canonicalPlaceSummary(row, row.images),
      listedAt: row.createdAt,
    }));
  }

  async suggest(userId: string, input: PlaceSuggestionInput): Promise<PlaceSuggestionResult> {
    return this.db.$transaction((tx) =>
      suggestCanonicalPlace(
        tx,
        userId,
        input,
        input.submissionOrigin,
        input.intent === "VENUES" ? null : "WATCH_SPOT",
        input.submissionOrigin === "OWNER" && input.venueLocation?.countryCode === input.countryCode
          ? (input.venueLocation ?? null)
          : null,
        input.intent !== "VENUES",
      ),
    );
  }

  async getApproved(placeId: string): Promise<PublicPlaceSummary | null> {
    const place = await this.db.place.findFirst({
      where: { id: placeId, moderationStatus: "APPROVED", archivedAt: null },
      select: {
        ...canonicalPlaceSelect,
        capabilities: {
          where: { kind: "PITCH", status: "APPROVED" },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!place) return null;
    const images = await this.db.placeImage.findMany({
      where: { placeId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return {
      ...canonicalPlaceSummary(place, images),
      hasApprovedPitch: place.capabilities.length > 0,
    };
  }

  async getManaged(placeId: string): Promise<ManagedPlaceSummary | null> {
    const place = await this.db.place.findUnique({
      where: { id: placeId },
      select: {
        ...canonicalPlaceSelect,
        moderationStatus: true,
        archivedAt: true,
        venueRegistration: true,
      },
    });
    if (!place) return null;
    const images = await this.db.placeImage.findMany({
      where: { placeId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return {
      ...canonicalPlaceSummary(place, images),
      moderationStatus: place.moderationStatus,
      ...(place.venueRegistration ? { venueRegistration: true } : {}),
      archivedAt: place.archivedAt?.toISOString() ?? null,
    };
  }

  async canManage(placeId: string, userId: string): Promise<boolean> {
    const place = await this.db.place.findUnique({
      where: { id: placeId },
      select: {
        suggestedByUserId: true,
        moderationStatus: true,
        ownerships: { where: { userId, revokedAt: null }, select: { id: true }, take: 1 },
      },
    });
    if (!place) return false;
    return canManagePlaceFacts(place, userId, place.ownerships.length > 0);
  }

  async canEditPitchListing(placeId: string, userId: string): Promise<boolean> {
    const place = await this.db.place.findFirst({
      where: {
        id: placeId,
        moderationStatus: "APPROVED",
        archivedAt: null,
        capabilities: { some: { kind: "PITCH", status: "APPROVED" } },
      },
      select: {
        suggestedByUserId: true,
        submissionOrigin: true,
        ownerships: { where: { revokedAt: null }, select: { userId: true } },
      },
    });
    if (!place) return false;
    return canEditPitchListingFacts(place, userId);
  }

  async update(placeId: string, input: PlaceUpdateInput): Promise<ManagedPlaceSummary> {
    return this.db.$transaction((tx) => this.updatePlaceInTransaction(tx, placeId, input));
  }

  async updatePitchListing(
    placeId: string,
    userId: string,
    input: PlaceUpdateInput,
  ): Promise<ManagedPlaceSummary | null> {
    return this.db.$transaction(async (tx) => {
      if (!(await lockPitchListingEditor(tx, placeId, userId))) return null;
      return this.updatePlaceInTransaction(tx, placeId, input);
    });
  }

  private async updatePlaceInTransaction(
    tx: Prisma.TransactionClient,
    placeId: string,
    input: PlaceUpdateInput,
  ): Promise<ManagedPlaceSummary> {
    const current = await tx.place.findUniqueOrThrow({
      where: { id: placeId },
      select: {
        name: true,
        address: true,
        phone: true,
        websiteUrl: true,
        latitude: true,
        longitude: true,
        capabilities: { where: { kind: "PITCH" }, select: { id: true }, take: 1 },
      },
    });
    const identity: PlaceIdentityInput = {
      name: input.name ?? current.name,
      address: input.address ?? current.address,
      phone: input.phone === undefined ? current.phone : input.phone,
      websiteUrl: input.websiteUrl === undefined ? current.websiteUrl : input.websiteUrl,
      latitude:
        input.latitude === undefined ? (current.latitude?.toNumber() ?? null) : input.latitude,
      longitude:
        input.longitude === undefined ? (current.longitude?.toNumber() ?? null) : input.longitude,
    };
    const identityChanged =
      identity.name !== current.name ||
      identity.address !== current.address ||
      identity.phone !== current.phone ||
      identity.websiteUrl !== current.websiteUrl ||
      identity.latitude !== (current.latitude?.toNumber() ?? null) ||
      identity.longitude !== (current.longitude?.toNumber() ?? null);
    if (identityChanged) {
      await lockCanonicalPlaceIdentity(tx, identity);
      if (
        await findCanonicalPlaceDuplicate(tx, identity, placeId, current.capabilities.length === 0)
      ) {
        throw new Error("PLACE_ALREADY_EXISTS");
      }
    }

    if (input.menuItems !== undefined) {
      await tx.placeMenuItem.deleteMany({ where: { placeId } });
    }
    const place = await tx.place.update({
      where: { id: placeId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.countryCode !== undefined ? { countryCode: input.countryCode } : {}),
        ...(input.houma !== undefined ? { houma: input.houma } : {}),
        ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
        ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.websiteUrl !== undefined ? { websiteUrl: input.websiteUrl } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.menuItems !== undefined
          ? { menuItems: { create: menuCreate(input.menuItems) } }
          : {}),
      },
      select: { ...canonicalPlaceSelect, moderationStatus: true, archivedAt: true },
    });
    const images = await tx.placeImage.findMany({
      where: { placeId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    return {
      ...canonicalPlaceSummary(place, images),
      moderationStatus: place.moderationStatus,
      archivedAt: place.archivedAt?.toISOString() ?? null,
    };
  }

  async updateVenueLocation(
    userId: string,
    placeId: string,
    input: PlaceVenueLocationUpdateInput,
  ): Promise<PlaceVenueLocation | null> {
    return this.db.$transaction(async (tx) => {
      if (!(await lockActiveVerifiedPlaceOwner(tx, placeId, userId))) return null;

      const before = await tx.place.findUniqueOrThrow({
        where: { id: placeId },
        select: { countryCode: true, timezone: true },
      });
      // Automatic initialization never overwrites: any existing country or time zone is returned
      // unchanged. The Place row is locked above, so concurrent initializers serialize here.
      if (input.onlyIfUnset && (before.countryCode !== null || before.timezone !== null)) {
        return before;
      }
      if (
        input.onlyIfTimezoneUnset &&
        (before.timezone !== null || before.countryCode !== input.countryCode)
      ) {
        return before;
      }
      // Only an actual time-zone change is guarded: an existing reservation keeps its instant, but
      // its venue-local meaning (opening hours, calendar day) would silently shift.
      if (
        before.timezone !== null &&
        before.timezone !== input.timezone &&
        (await this.reservations.lockAndHasUnendedReservations(tx, placeId))
      ) {
        throw activeReservationsError("change the venue time zone");
      }
      const after = await tx.place.update({
        where: { id: placeId },
        data: { countryCode: input.countryCode, timezone: input.timezone },
        select: { countryCode: true, timezone: true },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PLACE_VENUE_LOCATION_UPDATED",
          entityType: "Place",
          entityId: placeId,
          metadata: {
            before,
            after,
          },
        },
        tx,
      );
      return after;
    });
  }

  async archive(placeId: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      // Place first, then its fields (the owner-mutation lock order), so archive serializes with
      // booking creation and owner operations without deadlocking.
      await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Place" WHERE "id" = ${placeId} FOR UPDATE`);
      if (await this.reservations.lockAndHasUnendedReservations(tx, placeId)) {
        throw activeReservationsError("archive the venue");
      }
      await tx.place.update({ where: { id: placeId }, data: { archivedAt: new Date() } });
    });
  }

  async hasVerifiedOwnership(placeId: string, userId: string): Promise<boolean> {
    return Boolean(
      await this.db.placeOwnership.findFirst({
        where: { placeId, userId, revokedAt: null },
        select: { id: true },
      }),
    );
  }

  async ownerMediaImageLimit(placeId: string, userId: string): Promise<number | null> {
    const place = await this.db.place.findFirst({
      where: {
        id: placeId,
        OR: [
          { ownerships: { some: { userId, revokedAt: null } } },
          {
            suggestedByUserId: userId,
            submissionOrigin: "OWNER",
            moderationStatus: "PENDING",
            archivedAt: null,
          },
        ],
      },
      select: { venueRegistration: true },
    });
    return place
      ? place.venueRegistration
        ? PLACE_VENUE_OWNER_IMAGE_LIMIT
        : PLACE_OWNER_IMAGE_LIMIT
      : null;
  }

  private pendingPitchContributorWhere(placeId: string, userId: string): Prisma.PlaceWhereInput {
    return {
      id: placeId,
      suggestedByUserId: userId,
      submissionOrigin: "FANHUB",
      moderationStatus: "PENDING",
      archivedAt: null,
      capabilities: { some: { kind: "PITCH", status: "PENDING" } },
      ownerships: { none: { revokedAt: null } },
    };
  }

  async canContributePendingPitchMedia(placeId: string, userId: string): Promise<boolean> {
    return Boolean(
      await this.db.place.findFirst({
        where: this.pendingPitchContributorWhere(placeId, userId),
        select: { id: true },
      }),
    );
  }

  private async requirePendingPitchContributor(
    tx: Prisma.TransactionClient,
    placeId: string,
    userId: string,
  ) {
    const place = await tx.place.findFirst({
      where: this.pendingPitchContributorWhere(placeId, userId),
      select: { id: true },
    });
    if (!place)
      throw new PlaceMediaError(
        "PLACE_IMAGE_MANAGE_FORBIDDEN",
        "Pending Pitch contributor access required",
      );
  }

  async getImage(placeId: string, imageId: string): Promise<PlaceImageRecord | null> {
    return this.db.placeImage.findFirst({
      where: { id: imageId, placeId },
      select: { id: true, imageUrl: true, objectKey: true, sortOrder: true },
    });
  }

  private async lockGallery(tx: Prisma.TransactionClient, placeId: string): Promise<void> {
    // Serialize existing-gallery reads and writes across API processes until commit.
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "Place" WHERE "id" = ${placeId} FOR NO KEY UPDATE`,
    );
  }

  async prepareImageUpload(placeId: string, imageId: string, objectKey: string): Promise<void> {
    await this.db.outboxEvent.create({
      data: {
        id: imageId,
        topic: PLACE_IMAGE_RECONCILE_TOPIC,
        aggregateType: "PlaceImage",
        aggregateId: placeId,
        payload: { placeId, imageId, objectKey },
        // Existing reconciliation grace period exceeds the storage transport's 30s timeout.
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
  }

  async addPreparedImage(
    placeId: string,
    imageId: string,
    objectKey: string,
    maxImages: number,
    pendingPitchContributorId?: string,
  ): Promise<PublicPlaceImage> {
    return this.createImage(
      placeId,
      imageId,
      placeManagedImagePath(placeId, imageId),
      objectKey,
      maxImages,
      true,
      pendingPitchContributorId,
    );
  }

  async addImage(
    placeId: string,
    imageId: string,
    imageUrl: string,
    maxImages: number,
  ): Promise<PublicPlaceImage> {
    return this.createImage(placeId, imageId, imageUrl, null, maxImages, false);
  }

  private async createImage(
    placeId: string,
    imageId: string,
    imageUrl: string,
    objectKey: string | null,
    maxImages: number,
    prepared: boolean,
    pendingPitchContributorId?: string,
  ): Promise<PublicPlaceImage> {
    return this.db.$transaction(async (tx) => {
      await this.lockGallery(tx, placeId);
      if (pendingPitchContributorId)
        await this.requirePendingPitchContributor(tx, placeId, pendingPitchContributorId);
      if (prepared) {
        const intent = await tx.outboxEvent.deleteMany({
          where: {
            id: imageId,
            topic: PLACE_IMAGE_RECONCILE_TOPIC,
            aggregateId: placeId,
            payload: { equals: { placeId, imageId, objectKey } },
            status: "PENDING",
            attempts: 0,
            availableAt: { gt: new Date() },
          },
        });
        if (intent.count !== 1) throw new Error("PLACE_IMAGE_UPLOAD_EXPIRED");
      }
      const count = await tx.placeImage.count({ where: { placeId } });
      if (count >= maxImages) throw new Error("PLACE_IMAGE_LIMIT_REACHED");
      return tx.placeImage.create({
        data: { id: imageId, placeId, imageUrl, objectKey, sortOrder: count },
        select: { id: true, imageUrl: true, sortOrder: true },
      });
    });
  }

  async replaceImage(
    placeId: string,
    previousImageId: string,
    nextImageId: string,
    nextImageUrl: string,
    nextObjectKey: string | null,
    prepared: boolean,
  ): Promise<PublicPlaceImage> {
    return this.db.$transaction(async (tx) => {
      await this.lockGallery(tx, placeId);
      const previous = await tx.placeImage.findFirst({
        where: { id: previousImageId, placeId },
        select: { id: true, imageUrl: true, objectKey: true, sortOrder: true },
      });
      if (!previous) throw new Error("PLACE_IMAGE_STALE");

      if (prepared) {
        const intent = await tx.outboxEvent.deleteMany({
          where: {
            id: nextImageId,
            topic: PLACE_IMAGE_RECONCILE_TOPIC,
            aggregateId: placeId,
            payload: { equals: { placeId, imageId: nextImageId, objectKey: nextObjectKey } },
            status: "PENDING",
            attempts: 0,
            availableAt: { gt: new Date() },
          },
        });
        if (intent.count !== 1) throw new Error("PLACE_IMAGE_UPLOAD_EXPIRED");
      }

      // Delete and insert remain one committed gallery transition.
      await tx.placeImage.delete({ where: { id: previousImageId } });
      const previousObjectKey =
        previous.objectKey ??
        (previous.imageUrl === placeManagedImagePath(placeId, previousImageId)
          ? placeImageObjectKey(placeId, previousImageId)
          : null);
      if (previousObjectKey) {
        await tx.outboxEvent.create({
          data: {
            id: previousImageId,
            topic: PLACE_IMAGE_RECONCILE_TOPIC,
            aggregateType: "PlaceImage",
            aggregateId: placeId,
            payload: {
              placeId,
              imageId: previousImageId,
              objectKey: previousObjectKey,
            },
          },
        });
      }
      return tx.placeImage.create({
        data: {
          id: nextImageId,
          placeId,
          imageUrl: nextImageUrl,
          objectKey: nextObjectKey,
          sortOrder: previous.sortOrder,
        },
        select: { id: true, imageUrl: true, sortOrder: true },
      });
    });
  }

  async deleteImage(placeId: string, imageId: string): Promise<PublicPlaceImage | null> {
    return this.db.$transaction(async (tx) => {
      await this.lockGallery(tx, placeId);
      const existing = await tx.placeImage.findFirst({
        where: { id: imageId, placeId },
        select: { id: true, imageUrl: true, objectKey: true, sortOrder: true },
      });
      if (!existing) return null;
      await tx.placeImage.delete({ where: { id: imageId } });
      const existingObjectKey =
        existing.objectKey ??
        (existing.imageUrl === placeManagedImagePath(placeId, imageId)
          ? placeImageObjectKey(placeId, imageId)
          : null);
      if (existingObjectKey) {
        await tx.outboxEvent.create({
          data: {
            id: imageId,
            topic: PLACE_IMAGE_RECONCILE_TOPIC,
            aggregateType: "PlaceImage",
            aggregateId: placeId,
            payload: { placeId, imageId, objectKey: existingObjectKey },
          },
        });
      }
      const remaining = await tx.placeImage.findMany({
        where: { placeId },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      for (const [index, image] of remaining.entries()) {
        await tx.placeImage.update({
          where: { id: image.id },
          data: { sortOrder: 1000 + index },
        });
      }
      for (const [index, image] of remaining.entries()) {
        await tx.placeImage.update({ where: { id: image.id }, data: { sortOrder: index } });
      }
      return { id: existing.id, imageUrl: existing.imageUrl, sortOrder: existing.sortOrder };
    });
  }

  async reorderImages(
    placeId: string,
    imageIds: readonly string[],
    pendingPitchContributorId?: string,
  ): Promise<readonly PublicPlaceImage[]> {
    return this.db.$transaction(async (tx) => {
      await this.lockGallery(tx, placeId);
      if (pendingPitchContributorId)
        await this.requirePendingPitchContributor(tx, placeId, pendingPitchContributorId);
      const existing = await tx.placeImage.findMany({
        where: { placeId },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      const expected = new Set(existing.map((image) => image.id));
      if (
        imageIds.length !== existing.length ||
        new Set(imageIds).size !== imageIds.length ||
        imageIds.some((id) => !expected.has(id))
      ) {
        throw new Error("PLACE_IMAGE_ORDER_INVALID");
      }
      for (const [index, id] of imageIds.entries()) {
        await tx.placeImage.update({ where: { id }, data: { sortOrder: 1000 + index } });
      }
      for (const [index, id] of imageIds.entries()) {
        await tx.placeImage.update({ where: { id }, data: { sortOrder: index } });
      }
      return tx.placeImage.findMany({
        where: { placeId },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { id: true, imageUrl: true, sortOrder: true },
      });
    });
  }

  async claimOwnership(userId: string, placeId: string, input: PlaceOwnershipClaimInput) {
    return this.db.placeOwnershipClaim.upsert({
      where: { placeId_claimantUserId: { placeId, claimantUserId: userId } },
      create: { placeId, claimantUserId: userId, evidence: input.evidence },
      update: {
        evidence: input.evidence,
        status: "PENDING",
        reviewedByUserId: null,
        reviewedAt: null,
        reviewNote: null,
      },
      select: { id: true, status: true },
    });
  }

  async pendingPlaces(): Promise<readonly PlaceReviewQueueItem[]> {
    const rows = await this.db.place.findMany({
      where: {
        moderationStatus: "PENDING",
        archivedAt: null,
        gearUpShop: { is: null },
      },
      select: {
        ...canonicalPlaceSelect,
        moderationStatus: true,
        createdAt: true,
        reviewedAt: true,
        reviewNote: true,
        suggestedBy: {
          select: {
            id: true,
            presentation: { select: { username: true, displayName: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    const images = rows.length
      ? await this.db.placeImage.findMany({
          where: { placeId: { in: rows.map((row) => row.id) } },
          orderBy: [{ placeId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
        })
      : [];
    const byPlace = groupCanonicalPlaceImages(images);
    return rows
      .filter((row) => row.suggestedBy.presentation)
      .map((row) => ({
        id: row.id,
        status: row.moderationStatus,
        createdAt: row.createdAt.toISOString(),
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        reviewNote: row.reviewNote,
        applicant: {
          userId: row.suggestedBy.id,
          username: row.suggestedBy.presentation!.username,
          displayName: row.suggestedBy.presentation!.displayName,
        },
        place: canonicalPlaceSummary(row, byPlace.get(row.id) ?? []),
      }));
  }

  async pendingOwnershipClaims(): Promise<readonly PlaceOwnershipReviewQueueItem[]> {
    const rows = await this.db.placeOwnershipClaim.findMany({
      where: {
        status: "PENDING",
        place: { moderationStatus: "APPROVED", archivedAt: null },
      },
      select: {
        id: true,
        status: true,
        evidence: true,
        createdAt: true,
        reviewedAt: true,
        reviewNote: true,
        place: { select: canonicalPlaceSelect },
        claimant: {
          select: {
            id: true,
            presentation: { select: { username: true, displayName: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    const images = rows.length
      ? await this.db.placeImage.findMany({
          where: { placeId: { in: rows.map((row) => row.place.id) } },
          orderBy: [{ placeId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
        })
      : [];
    const byPlace = groupCanonicalPlaceImages(images);
    return rows
      .filter((row) => row.claimant.presentation)
      .map((row) => ({
        id: row.id,
        status: row.status,
        evidence: row.evidence,
        createdAt: row.createdAt.toISOString(),
        reviewedAt: row.reviewedAt?.toISOString() ?? null,
        reviewNote: row.reviewNote,
        applicant: {
          userId: row.claimant.id,
          username: row.claimant.presentation!.username,
          displayName: row.claimant.presentation!.displayName,
        },
        place: canonicalPlaceSummary(row.place, byPlace.get(row.place.id) ?? []),
      }));
  }

  async reviewPlace(actorUserId: string, placeId: string, input: PlaceModerationDecision) {
    const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    return this.db.$transaction(async (tx) => {
      const reviewedAt = new Date();
      const result = await tx.place.updateMany({
        where: { id: placeId, moderationStatus: "PENDING", archivedAt: null },
        data: {
          moderationStatus: status,
          reviewedByUserId: actorUserId,
          reviewedAt,
          reviewNote: input.note ?? null,
        },
      });
      if (!result.count) return false;

      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: `PLACE_${status}`,
          entityType: "Place",
          entityId: placeId,
          metadata: { note: input.note ?? null },
        },
        tx,
      );
      return true;
    });
  }

  async reviewOwnershipClaim(actorUserId: string, claimId: string, input: PlaceModerationDecision) {
    const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    return this.db.$transaction(async (tx) => {
      const claim = await tx.placeOwnershipClaim.findFirst({
        where: {
          id: claimId,
          status: "PENDING",
          place: { moderationStatus: "APPROVED", archivedAt: null },
        },
        select: { placeId: true, claimantUserId: true },
      });
      if (!claim) return false;
      if (!(await lockApprovedPlaceOwnershipLifecycle(tx, claim.placeId))) return false;
      const currentClaim = await tx.placeOwnershipClaim.findFirst({
        where: { id: claimId, status: "PENDING", placeId: claim.placeId },
        select: { claimantUserId: true },
      });
      if (!currentClaim) return false;
      const reviewedAt = new Date();
      const result = await tx.placeOwnershipClaim.updateMany({
        where: { id: claimId, status: "PENDING" },
        data: {
          status,
          reviewedByUserId: actorUserId,
          reviewedAt,
          reviewNote: input.note ?? null,
        },
      });
      if (!result.count) return false;
      if (status === "APPROVED") {
        await tx.placeOwnership.upsert({
          where: {
            placeId_userId: { placeId: claim.placeId, userId: currentClaim.claimantUserId },
          },
          create: {
            placeId: claim.placeId,
            userId: currentClaim.claimantUserId,
            verifiedByUserId: actorUserId,
            verifiedAt: reviewedAt,
          },
          update: {
            verifiedByUserId: actorUserId,
            verifiedAt: reviewedAt,
            revokedAt: null,
          },
        });
      }
      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: `PLACE_OWNERSHIP_${status}`,
          entityType: "PlaceOwnershipClaim",
          entityId: claimId,
          metadata: { placeId: claim.placeId, note: input.note ?? null },
        },
        tx,
      );
      return true;
    });
  }
}
