import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  RideCommunityMembershipReader,
  RideCommunitySummary,
} from "../application/ride-community-membership.reader.js";
import type {
  RideAthletesCommunitySummary,
  RideAthletesMembershipReader,
} from "../application/ride-athletes-membership.reader.js";
import type {
  RideCanonicalPlaceReference,
  RideDestinationMapLocationReader,
  RideDestinationEventReference,
  RideDestinationPlaceReference,
  RideEventReferenceReader,
  RidePlaceReferenceReader,
} from "../application/ride-reference.readers.js";
import type { PublicRideMapLocation } from "@hooma/contracts/rides";

export class PrismaRideReferenceReader
  implements
    RideEventReferenceReader,
    RidePlaceReferenceReader,
    RideDestinationMapLocationReader,
    RideCommunityMembershipReader,
    RideAthletesMembershipReader
{
  constructor(private readonly db: PrismaClient) {}

  async resolveRideDestinationEvent(
    eventId: string,
  ): Promise<RideDestinationEventReference | null> {
    const event = await this.db.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        startsAt: true,
        status: true,
        type: true,
        place: { select: canonicalPlaceSelect },
      },
    });
    if (!event) return null;

    return {
      id: event.id,
      title: event.title,
      startsAt: event.startsAt,
      status: event.status,
      type: event.type,
      venue: event.place ? eligibleCanonicalPlace(event.place) : null,
    };
  }

  async resolveRideDestinationPlace(
    placeId: string,
  ): Promise<RideDestinationPlaceReference | null> {
    const place = await this.db.place.findFirst({
      where: { id: placeId, moderationStatus: "APPROVED", archivedAt: null },
      select: {
        id: true,
        name: true,
        address: true,
        city: true,
        houma: true,
        latitude: true,
        longitude: true,
      },
    });
    if (!place) return null;

    return {
      id: place.id,
      name: place.name,
      address: place.address,
      city: place.city,
      houma: place.houma,
      latitude: decimalCoordinate(place.latitude),
      longitude: decimalCoordinate(place.longitude),
      status: "APPROVED",
    };
  }

  async resolvePublicRideDestinationMapLocation(offerId: string) {
    // Prisma may load relations in separate statements. RepeatableRead keeps the
    // Ride, Event and Place facts in one snapshot even during destination edits.
    return this.db.$transaction(
      async (tx) => {
        const location = {
          name: true,
          city: true,
          houma: true,
          latitude: true,
          longitude: true,
          moderationStatus: true,
          archivedAt: true,
        } as const;
        const offer = await tx.rideOffer.findFirst({
          where: {
            id: offerId,
            status: { in: ["OPEN", "FULL"] },
            departureAt: { gt: new Date() },
          },
          select: {
            originAreaLabel: true,
            customDestinationLabel: true,
            customDestinationLatitude: true,
            customDestinationLongitude: true,
            destinationPlace: { select: location },
            destinationEvent: {
              select: { title: true, status: true, place: { select: location } },
            },
          },
        });
        if (!offer) return null;
        if (offer.customDestinationLabel !== null) {
          return {
            destinationLabel: offer.customDestinationLabel,
            originAreaLabel: offer.originAreaLabel,
            searchText: offer.customDestinationLabel,
            location: publicMapLocation(offer.customDestinationLabel, {
              latitude: offer.customDestinationLatitude,
              longitude: offer.customDestinationLongitude,
            }),
          };
        }
        const event = offer.destinationEvent;
        const eventEligible =
          !event || event.status === "PUBLISHED" || event.status === "COMPLETED";
        const place = event ? event.place : offer.destinationPlace;
        const placeEligible = Boolean(
          place && place.moderationStatus === "APPROVED" && place.archivedAt === null,
        );
        const destinationLabel = event
          ? eventEligible
            ? event.title
            : null
          : placeEligible
            ? place!.name
            : null;
        const resolvedLocation =
          eventEligible && placeEligible && place
            ? publicMapLocation(destinationLabel ?? place.name, place)
            : null;
        return {
          destinationLabel,
          originAreaLabel: offer.originAreaLabel,
          searchText:
            destinationLabel && placeEligible && place
              ? `${destinationLabel} ${place.city ?? ""} ${place.houma ?? ""}`.trim()
              : destinationLabel,
          location: resolvedLocation,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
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

  async listActiveMembershipAthletesCommunities(
    userId: string,
  ): Promise<RideAthletesCommunitySummary[]> {
    return activeMembershipAthletesCommunities(this.db, userId);
  }

  async isActiveMemberOfAthletesCommunity(
    userId: string,
    athletesCommunityId: string,
  ): Promise<boolean> {
    return isActiveAthletesMember(this.db, userId, athletesCommunityId);
  }
}

const canonicalPlaceSelect = {
  id: true,
  name: true,
  address: true,
  latitude: true,
  longitude: true,
  moderationStatus: true,
  archivedAt: true,
} as const;

function eligibleCanonicalPlace(place: {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly latitude: { toNumber(): number } | null;
  readonly longitude: { toNumber(): number } | null;
  readonly moderationStatus: string;
  readonly archivedAt: Date | null;
}): RideCanonicalPlaceReference | null {
  if (place.moderationStatus !== "APPROVED" || place.archivedAt !== null) return null;
  return {
    id: place.id,
    name: place.name,
    address: place.address,
    latitude: decimalCoordinate(place.latitude),
    longitude: decimalCoordinate(place.longitude),
  };
}

function decimalCoordinate(value: { toNumber(): number } | null): number | null {
  return value === null ? null : value.toNumber();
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

/** Athletes active membership uses the same rule as Athletes: unarchived community, membership not left. */
export async function activeMembershipAthletesCommunities(
  db: Prisma.TransactionClient | PrismaClient,
  userId: string,
): Promise<RideAthletesCommunitySummary[]> {
  const rows = await db.athletesMembership.findMany({
    where: { userId, leftAt: null, athletesCommunity: { status: "ACTIVE" } },
    orderBy: [{ joinedAt: "asc" }, { athletesCommunityId: "asc" }],
    select: { athletesCommunity: { select: { id: true, name: true, slug: true } } },
  });
  return rows.map((row) => row.athletesCommunity);
}

export async function isActiveAthletesMember(
  db: Prisma.TransactionClient | PrismaClient,
  userId: string,
  athletesCommunityId: string,
): Promise<boolean> {
  const membership = await db.athletesMembership.findFirst({
    where: { userId, athletesCommunityId, leftAt: null, athletesCommunity: { status: "ACTIVE" } },
    select: { athletesCommunityId: true },
  });
  return membership !== null;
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

/** The audience facts that decide who may see (and so reply to) one Ride request. */
export interface RideRequestAudienceTarget {
  readonly audienceScope: "GLOBAL" | "COMMUNITY" | "ATHLETES_COMMUNITY";
  readonly communityIds: readonly string[];
  readonly athletesCommunityIds: readonly string[];
  readonly requesterUserId: string;
}

/**
 * The one Ride audience authority for who may see a request: GLOBAL is visible to any signed-in
 * viewer; a HOOMA or Athletes request is visible only when the viewer AND the requester are both
 * active members of the same targeted, active community. HOOMA and Athletes memberships stay
 * distinct and an empty target set fails closed. With `lockMemberships` (transaction client only)
 * the active membership rows are share-locked first, so a concurrent removal waits for this
 * transaction instead of slipping past a check that is already stale at commit.
 */
export async function isRequestAudienceVisibleToViewer(
  db: Prisma.TransactionClient | PrismaClient,
  target: RideRequestAudienceTarget,
  viewerUserId: string,
  options: { readonly lockMemberships?: boolean } = {},
): Promise<boolean> {
  if (target.audienceScope === "GLOBAL") return true;
  const community = target.audienceScope === "COMMUNITY";
  const ids = community ? target.communityIds : target.athletesCommunityIds;
  if (ids.length === 0) return false;
  if (options.lockMemberships) {
    const table = Prisma.raw(community ? '"CommunityMembership"' : '"AthletesMembership"');
    const column = Prisma.raw(community ? '"communityId"' : '"athletesCommunityId"');
    await db.$queryRaw(
      Prisma.sql`SELECT "userId" FROM ${table} WHERE ${column} IN (${Prisma.join([...ids])}) AND "userId" IN (${Prisma.join([viewerUserId, target.requesterUserId])}) AND "leftAt" IS NULL FOR SHARE`,
    );
  }
  const isActive = community ? isActiveCommunityMember : isActiveAthletesMember;
  for (const id of ids) {
    if ((await isActive(db, viewerUserId, id)) && (await isActive(db, target.requesterUserId, id)))
      return true;
  }
  return false;
}
