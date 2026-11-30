import { type Prisma, type PrismaClient } from "@hooma/database";
import type {
  RideCommunityMembershipReader,
  RideCommunitySummary,
} from "../application/ride-community-membership.reader.js";
import type {
  RideDestinationMapLocationReader,
  RideDestinationEventReference,
  RideDestinationPlaceReference,
  RideEventReferenceReader,
  RidePlaceReferenceReader,
} from "../application/ride-reference.readers.js";
import type { PublicRideMapLocation, RideDestinationSummary } from "@hooma/contracts/rides";

export class PrismaRideReferenceReader
  implements
    RideEventReferenceReader,
    RidePlaceReferenceReader,
    RideDestinationMapLocationReader,
    RideCommunityMembershipReader
{
  constructor(private readonly db: PrismaClient) {}

  async resolveRideDestinationEvent(
    eventId: string,
  ): Promise<RideDestinationEventReference | null> {
    const event = await this.db.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true, startsAt: true, status: true },
    });

    return event;
  }

  async resolveRideDestinationPlace(
    placeId: string,
  ): Promise<RideDestinationPlaceReference | null> {
    const place = await this.db.place.findFirst({
      where: { id: placeId, moderationStatus: "APPROVED", archivedAt: null },
      select: { id: true, name: true, city: true, houma: true },
    });
    if (!place) return null;

    return { ...place, status: "APPROVED" };
  }

  async resolvePublicRideDestinationMapLocation(
    destination: RideDestinationSummary,
    offerId?: string,
  ): Promise<PublicRideMapLocation | null> {
    if (destination.type === "CUSTOM") {
      if (!offerId) return null;
      const offer = await this.db.rideOffer.findFirst({
        where: {
          id: offerId,
          status: { in: ["OPEN", "FULL", "DEPARTED"] },
          customDestinationLabel: { not: null },
        },
        select: {
          customDestinationLabel: true,
          customDestinationLatitude: true,
          customDestinationLongitude: true,
        },
      });
      if (!offer || offer.customDestinationLabel === null) return null;
      return publicMapLocation(offer.customDestinationLabel, {
        latitude: offer.customDestinationLatitude,
        longitude: offer.customDestinationLongitude,
      });
    }

    if (destination.type === "PLACE") {
      const place = await this.db.place.findFirst({
        where: { id: destination.placeId, moderationStatus: "APPROVED", archivedAt: null },
        select: { latitude: true, longitude: true },
      });
      return publicMapLocation(destination.name, place);
    }

    const event = await this.db.event.findFirst({
      where: { id: destination.eventId, status: { in: ["PUBLISHED", "COMPLETED"] } },
      select: {
        status: true,
        place: {
          select: {
            latitude: true,
            longitude: true,
            moderationStatus: true,
            archivedAt: true,
          },
        },
      },
    });
    const place =
      event?.place?.moderationStatus === "APPROVED" && event.place.archivedAt === null
        ? event.place
        : null;
    return publicMapLocation(destination.title, place);
  }

  async listActiveMembershipCommunities(userId: string): Promise<RideCommunitySummary[]> {
    return activeMembershipCommunities(this.db, userId);
  }

  async isActiveMemberOfCommunity(userId: string, communityId: string): Promise<boolean> {
    const membership = await this.db.communityMembership.findFirst({
      where: { userId, communityId, leftAt: null, community: { status: "ACTIVE" } },
      select: { communityId: true },
    });
    return membership !== null;
  }
}

function publicMapLocation(
  label: string,
  place: {
    readonly latitude: { toNumber(): number } | number | null;
    readonly longitude: { toNumber(): number } | number | null;
  } | null,
): PublicRideMapLocation | null {
  if (!place || place.latitude === null || place.longitude === null) return null;
  const latitude = typeof place.latitude === "number" ? place.latitude : place.latitude.toNumber();
  const longitude =
    typeof place.longitude === "number" ? place.longitude : place.longitude.toNumber();
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { label, latitude, longitude };
}

export async function activeMembershipCommunities(
  db: Prisma.TransactionClient | PrismaClient,
  userId: string,
): Promise<RideCommunitySummary[]> {
  const rows = await db.communityMembership.findMany({
    where: { userId, leftAt: null, community: { status: "ACTIVE" } },
    orderBy: [{ joinedAt: "asc" }, { communityId: "asc" }],
    select: { community: { select: { id: true, name: true, slug: true } } },
  });
  return rows.map((row) => row.community);
}

export async function isActiveCommunityMember(
  db: Prisma.TransactionClient | PrismaClient,
  userId: string,
  communityId: string,
): Promise<boolean> {
  const membership = await db.communityMembership.findFirst({
    where: { userId, communityId, leftAt: null, community: { status: "ACTIVE" } },
    select: { communityId: true },
  });
  return membership !== null;
}
