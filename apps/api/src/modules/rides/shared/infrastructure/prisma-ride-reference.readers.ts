import type { RideCommunityKind } from "@hooma/contracts/rides";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  RideCommunityMembershipReader,
  RideCommunitySummary,
} from "../application/ride-community-membership.reader.js";
import type {
  RideCanonicalPlaceReference,
  RideDestinationMapLocationReader,
  RideDestinationEventReference,
  RideDestinationPlaceReference,
  RideEventReferenceReader,
  RidePlaceReferenceReader,
} from "../application/ride-reference.readers.js";
import {
  activeAthletesCommunities,
  activeMembershipCommunities,
  isActiveCommunityMember,
} from "./ride-community-audience.js";
import {
  hasPrivateVenue,
  isEligibleDestinationPlace,
  isPublicDestinationEvent,
  publicMapLocation,
} from "./ride-destination-map-location.js";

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
              select: {
                title: true,
                status: true,
                playDetails: { select: { visibility: true } },
                place: { select: location },
              },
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
        const eventEligible = !event || isPublicDestinationEvent(event.status);
        const place = event ? event.place : offer.destinationPlace;
        const placeEligible =
          !(event && hasPrivateVenue(event)) && isEligibleDestinationPlace(place);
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

  async listActiveMembershipAthletes(userId: string) {
    return activeAthletesCommunities(this.db, userId);
  }

  async isActiveMemberOfCommunity(
    userId: string,
    communityId: string,
    kind?: RideCommunityKind,
  ): Promise<boolean> {
    if (kind === "ATHLETES") {
      return Boolean(
        await this.db.athletesMembership.findFirst({
          where: {
            userId,
            leftAt: null,
            athletesCommunityId: communityId,
            athletesCommunity: { status: "ACTIVE" },
          },
          select: { id: true },
        }),
      );
    }
    return isActiveCommunityMember(this.db, userId, communityId);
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
  if (!isEligibleDestinationPlace(place)) return null;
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
