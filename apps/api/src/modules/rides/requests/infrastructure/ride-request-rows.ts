import { cashCurrencySchema } from "@hooma/contracts/money";
import type {
  PublicRideRequest,
  RideDestinationSummary,
  RideRequestCommunityFeedItem,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideTeams,
} from "@hooma/contracts/rides";
import { Prisma } from "@hooma/database";
import { rideRequestDestinationMapSelect } from "../../shared/infrastructure/ride-destination-map-location.js";
import {
  ownerDestinationLocation,
  privateLocationFromRow,
} from "../../shared/infrastructure/ride-endpoint-rows.js";

export const publicRideRequestSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  id: true,
  context: true,
  status: true,
  eventId: true,
  destinationPlaceId: true,
  customDestinationLabel: true,
  pickupAreaLabel: true,
  desiredDepartureAt: true,
  passengerCount: true,
  compensationType: true,
  compensationAmountMinor: true,
  compensationCurrency: true,
  compensationBasis: true,
  note: true,
  matchDayLeg: true,
  endpointPolicy: true,
  teamAName: true,
  teamBName: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  audienceScope: true,
  destinationEvent: { select: { id: true, title: true, startsAt: true } },
  destinationPlace: { select: { id: true, name: true, city: true, houma: true } },
});

export const ownerRideRequestSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  ...publicRideRequestSelect,
  customDestinationLatitude: true,
  customDestinationLongitude: true,
  pickupPlaceId: true,
  pickupEventId: true,
  pickupLocationLabel: true,
  pickupLatitude: true,
  pickupLongitude: true,
  requesterUserId: true,
  invitedDriver: {
    select: { presentation: { select: { displayName: true, username: true } } },
  },
  athletesAudiences: {
    orderBy: { athletesCommunityId: "asc" },
    select: { athletesCommunity: { select: { id: true, name: true, slug: true, status: true } } },
  },
  communityAudiences: {
    orderBy: [{ createdAt: "asc" }, { communityId: "asc" }],
    select: { community: { select: { id: true, name: true, slug: true, status: true } } },
  },
});

// Single Request reads also project the authorized public destination point; list reads do not.
export const publicRideRequestDetailSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  ...publicRideRequestSelect,
  ...rideRequestDestinationMapSelect,
});

export const ownerRideRequestDetailSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  ...ownerRideRequestSelect,
  ...rideRequestDestinationMapSelect,
});

export type PublicRideRequestRow = Prisma.RideRequestGetPayload<{
  select: typeof publicRideRequestSelect;
}>;

export type OwnerRideRequestRow = Prisma.RideRequestGetPayload<{
  select: typeof ownerRideRequestSelect;
}>;

export function rideTeamsData(teams: RideTeams | null) {
  return { teamAName: teams?.teamA ?? null, teamBName: teams?.teamB ?? null };
}

export function rideTeamsFromRow(
  row: Pick<PublicRideRequestRow, "teamAName" | "teamBName">,
): RideTeams | null {
  return row.teamAName && row.teamBName ? { teamA: row.teamAName, teamB: row.teamBName } : null;
}

export function requestCompensationData(
  input: NonNullable<RideRequestCreateInput["compensationTerms"]>,
): {
  readonly compensationType: "FREE" | "CASH";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
  readonly compensationBasis: null;
} {
  if (input.type === "FREE") {
    return {
      compensationType: "FREE",
      compensationAmountMinor: null,
      compensationCurrency: null,
      compensationBasis: null,
    };
  }
  return {
    compensationType: "CASH",
    compensationAmountMinor: input.amountMinor,
    compensationCurrency: input.currency,
    compensationBasis: null,
  };
}

export function rideRequestDestinationSummary(
  row: Pick<
    PublicRideRequestRow,
    | "eventId"
    | "destinationEvent"
    | "destinationPlaceId"
    | "destinationPlace"
    | "customDestinationLabel"
  >,
): RideDestinationSummary {
  if (row.eventId) {
    if (!row.destinationEvent) throw new Error("RIDE_DESTINATION_EVENT_MISSING");

    return {
      type: "EVENT",
      eventId: row.destinationEvent.id,
      title: row.destinationEvent.title,
      startsAt: row.destinationEvent.startsAt.toISOString(),
    };
  }

  if (row.destinationPlaceId) {
    if (!row.destinationPlace) throw new Error("RIDE_DESTINATION_PLACE_MISSING");

    return {
      type: "PLACE",
      placeId: row.destinationPlace.id,
      name: row.destinationPlace.name,
      city: row.destinationPlace.city,
      houma: row.destinationPlace.houma,
    };
  }

  if (!row.customDestinationLabel) throw new Error("RIDE_DESTINATION_CUSTOM_MISSING");
  return { type: "CUSTOM", label: row.customDestinationLabel };
}

export function serializeCommunityRideRequest(
  row: PublicRideRequestRow,
): RideRequestCommunityFeedItem {
  return {
    ...serializePublicRideRequest(row),
    href: `/rides?context=${encodeURIComponent(row.context)}`,
  };
}

export function serializeOwnerRideRequest(row: OwnerRideRequestRow): RideRequestForOwner {
  return {
    ...serializePublicRideRequest(row),
    customDestinationLocation: ownerDestinationLocation(row),
    pickupLocation: privateLocationFromRow(
      row.pickupLocationLabel,
      row.pickupLatitude,
      row.pickupLongitude,
    ),
    matchDayLeg: row.matchDayLeg ?? null,
    endpointPolicy: row.endpointPolicy ?? null,
    pickupPlaceId: row.pickupPlaceId,
    pickupEventId: row.pickupEventId,
    requesterUserId: row.requesterUserId,
    audience:
      row.audienceScope === "GLOBAL"
        ? { scope: "GLOBAL" }
        : row.audienceScope === "DRIVER"
          ? { scope: "DRIVER", driver: row.invitedDriver?.presentation ?? null }
          : {
              scope: "COMMUNITY",
              communities: [
                ...row.communityAudiences
                  .filter((audience) => audience.community.status === "ACTIVE")
                  .map((audience) => ({
                    id: audience.community.id,
                    name: audience.community.name,
                    slug: audience.community.slug,
                  })),
                ...row.athletesAudiences
                  .filter(({ athletesCommunity }) => athletesCommunity.status === "ACTIVE")
                  .map(({ athletesCommunity: { id, name, slug } }) => ({
                    id,
                    name,
                    slug,
                    kind: "ATHLETES" as const,
                  })),
              ],
            },
  };
}

export function serializePublicRideRequest(row: PublicRideRequestRow): PublicRideRequest {
  return {
    id: row.id,
    context: row.context,
    status: row.status,
    destination: rideRequestDestinationSummary(row),
    pickupAreaLabel: row.pickupAreaLabel,
    desiredDepartureAt: row.desiredDepartureAt.toISOString(),
    passengerCount: row.passengerCount,
    compensationTerms: serializeRequestCompensation(row),
    note: row.note,
    matchDayLeg: row.matchDayLeg ?? null,
    endpointPolicy: row.endpointPolicy ?? null,
    teams: rideTeamsFromRow(row),
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeRequestCompensation(row: {
  readonly compensationType: "FREE" | "CASH";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
}): PublicRideRequest["compensationTerms"] {
  if (row.compensationType === "FREE") return { type: "FREE" };
  if (row.compensationAmountMinor === null || row.compensationCurrency === null) {
    throw new Error("RIDE_REQUEST_COMPENSATION_MISSING");
  }
  return {
    type: "CASH",
    amountMinor: row.compensationAmountMinor,
    currency: cashCurrencySchema.parse(row.compensationCurrency),
  };
}
