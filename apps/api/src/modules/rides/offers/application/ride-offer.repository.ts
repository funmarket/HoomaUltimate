import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { CreatedRide, RideCreation } from "../../shared/application/ride-create-once.js";
import type {
  PublicRideOffer,
  PublicRideOfferList,
  RideContext,
  RideCommunityBoardOffer,
  RideCommunityKind,
  RideCommunityTargets,
  RideMineListQuery,
  RideMineOfferList,
  RideOfferCreateInput,
  RideOfferStatus,
  RideStop,
  RideDestinationInput,
  RideMatchDayLeg,
  RideOfferUpdateInput,
  RidePickupInput,
  RidePrivateLocation,
  RideParticipation,
} from "@hooma/contracts/rides";

export interface RideOfferListInput {
  readonly limit: number;
  readonly cursor?: string;
  readonly context?: RideContext;
  readonly eventId?: string;
  readonly destinationPlaceId?: string;
  /** Only Rides whose public destination is around this point. */
  readonly near?: GeographicCoordinates;
  readonly from?: Date;
}

/** Create input after the service has resolved the pickup or origin to its private location. */
export type RideOfferCreateRecord = Omit<
  RideOfferCreateInput,
  "originLocation" | "matchDayLeg" | "idempotencyKey"
> & {
  readonly creation?: RideCreation | null;
  readonly originLocation?: RidePrivateLocation | null | undefined;
  readonly matchDayLeg?: RideMatchDayLeg | null | undefined;
  readonly originPlaceId?: string | null | undefined;
  readonly originEventId?: string | null | undefined;
};

export type RideOfferUpdateRecord = Omit<RideOfferUpdateInput, "originLocation"> & {
  readonly originLocation?: RidePrivateLocation | null | undefined;
  readonly originPlaceId?: string | null | undefined;
  readonly originEventId?: string | null | undefined;
};

export interface RideOfferJourneyState {
  readonly context: RideContext;
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly destination: RideDestinationInput;
  readonly pickup: RidePickupInput | null;
}

export type RideOfferForOwnerRecord = PublicRideOffer & {
  readonly driverUserId: string;
  readonly completedAt: string | null;
  readonly endedEarlyAt: string | null;
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly originPlaceId: string | null;
  readonly originEventId: string | null;
  readonly participations: readonly RideParticipation[];
  readonly customDestinationLocation?: {
    readonly latitude: number;
    readonly longitude: number;
  } | null;
  readonly originLocation?: {
    readonly label: string;
    readonly latitude: number;
    readonly longitude: number;
  } | null;
};

export interface RideOfferRepository {
  listForCommunityBoard(
    userId: string,
    communityId: string,
    limit: number,
    kind?: RideCommunityKind,
  ): Promise<RideCommunityBoardOffer[]>;
  getCommunityTargets(userId: string, offerId: string): Promise<RideCommunityTargets>;
  setCommunityTargets(
    userId: string,
    offerId: string,
    targets: RideCommunityTargets,
  ): Promise<RideCommunityTargets>;
  listPublic(input: RideOfferListInput): Promise<PublicRideOfferList>;
  listForDriver(driverUserId: string, input: RideMineListQuery): Promise<RideMineOfferList>;
  getPublic(rideOfferId: string): Promise<PublicRideOffer | null>;
  getAuthorizedHistory(rideOfferId: string, viewerUserId: string): Promise<PublicRideOffer | null>;
  getForOwner(rideOfferId: string, driverUserId: string): Promise<RideOfferForOwnerRecord | null>;
  /** The Offer's stops with their points, for its driver and for a passenger whose seat is accepted; null for anyone else. */
  listStopsForViewer(
    rideOfferId: string,
    viewerUserId: string,
  ): Promise<readonly RideStop[] | null>;
  getPrivateOriginForViewer(
    rideOfferId: string,
    viewerUserId: string,
  ): Promise<{ label: string; latitude: number; longitude: number } | null>;
  /** Stores an Offer; a creation key this driver already used raises RideCreationTakenError. */
  create(driverUserId: string, input: RideOfferCreateRecord): Promise<RideOfferForOwnerRecord>;
  findCreated(
    driverUserId: string,
    creationKey: string,
  ): Promise<CreatedRide<RideOfferForOwnerRecord> | null>;
  update(
    rideOfferId: string,
    driverUserId: string,
    input: RideOfferUpdateRecord,
  ): Promise<RideOfferForOwnerRecord | null>;
  /** The stored journey as contract-shaped inputs, read for owner-scoped edit validation. */
  getJourneyState(rideOfferId: string, driverUserId: string): Promise<RideOfferJourneyState | null>;
  updateStatus(
    rideOfferId: string,
    driverUserId: string,
    status: RideOfferStatus,
    options?: { readonly endedEarly?: boolean },
  ): Promise<RideOfferForOwnerRecord | null>;
}
