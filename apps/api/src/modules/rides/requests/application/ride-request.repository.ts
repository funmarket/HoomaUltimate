import type { CreatedRide, RideCreation } from "../../shared/application/ride-create-once.js";
import type { RideCommunityKind } from "@hooma/contracts/rides";
import type {
  PublicRideRequest,
  PublicRideRequestList,
  RideContext,
  RideMineListQuery,
  RideCommunityBoardFeed,
  RideRequestAudienceCommand,
  RideRequestCommunityFeed,
  RideDestinationInput,
  RideEndpointPolicy,
  RideMatchDayLeg,
  RidePickupInput,
  RidePrivateLocation,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestForOwnerList,
  RideRequestStatus,
  RideRequestUpdateInput,
  RideTeams,
} from "@hooma/contracts/rides";

/** Who may see a Request, after the service has turned a chosen driver's username into their account. */
export type RideRequestAudienceRecord =
  RideRequestAudienceCommand | { readonly scope: "DRIVER"; readonly driverUserId: string };

/** Create input after the service has resolved the pickup to its private location. */
export type RideRequestCreateRecord = Omit<
  RideRequestCreateInput,
  "pickupLocation" | "matchDayLeg" | "endpointPolicy" | "idempotencyKey" | "teams" | "audience"
> & {
  readonly audience?: RideRequestAudienceRecord | undefined;
  readonly teams?: RideTeams | null | undefined;
  readonly creation?: RideCreation | null;
  readonly pickupLocation?: RidePrivateLocation | null | undefined;
  readonly matchDayLeg?: RideMatchDayLeg | null | undefined;
  readonly endpointPolicy?: RideEndpointPolicy | null | undefined;
  readonly pickupPlaceId?: string | null | undefined;
  readonly pickupEventId?: string | null | undefined;
};

export type RideRequestUpdateRecord = Omit<RideRequestUpdateInput, "pickupLocation" | "teams"> & {
  /** Undefined keeps the stored teams; null clears them. */
  readonly teams?: RideTeams | null | undefined;
  readonly pickupLocation?: RidePrivateLocation | null | undefined;
  readonly pickupPlaceId?: string | null | undefined;
  readonly pickupEventId?: string | null | undefined;
};

export interface RideRequestJourneyState {
  readonly context: RideContext;
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly endpointPolicy: RideEndpointPolicy | null;
  readonly destination: RideDestinationInput;
  readonly pickup: RidePickupInput | null;
}

export interface RideRequestListInput {
  readonly limit: number;
  readonly cursor?: string;
  readonly context?: RideContext;
  readonly eventId?: string;
  readonly destinationPlaceId?: string;
  readonly from?: Date;
}

export interface RideWhistleContextRecord {
  readonly requesterUserId: string;
}

export interface RideCommunityRequestListInput {
  readonly kind?: RideCommunityKind;
  readonly communityId: string;
  readonly viewerUserId: string;
  readonly limit: number;
  readonly cursor?: string;
}

export interface RideRequestRepository {
  listPublic(input: RideRequestListInput): Promise<PublicRideRequestList>;
  listForCommunity(input: RideCommunityRequestListInput): Promise<RideRequestCommunityFeed>;
  listForCommunityBoard(
    input: Omit<RideCommunityRequestListInput, "cursor">,
  ): Promise<RideCommunityBoardFeed>;
  listForRequester(
    requesterUserId: string,
    input: RideMineListQuery,
  ): Promise<RideRequestForOwnerList>;
  getPublic(rideRequestId: string): Promise<PublicRideRequest | null>;
  getForCommunity(input: {
    readonly kind?: RideCommunityKind;
    readonly communityId: string;
    readonly viewerUserId: string;
    readonly rideRequestId: string;
  }): Promise<PublicRideRequest | null>;
  getCommunityWhistleContext(input: {
    readonly viewerUserId: string;
    readonly rideRequestId: string;
  }): Promise<RideWhistleContextRecord | null>;
  /** The open Request this driver was asked for; null for anyone else. */
  getForInvitedDriver(
    rideRequestId: string,
    driverUserId: string,
  ): Promise<PublicRideRequest | null>;
  getForRequester(
    rideRequestId: string,
    requesterUserId: string,
  ): Promise<RideRequestForOwner | null>;
  /** Stores a Request; a creation key this requester already used raises RideCreationTakenError. */
  create(requesterUserId: string, input: RideRequestCreateRecord): Promise<RideRequestForOwner>;
  findCreated(
    requesterUserId: string,
    creationKey: string,
  ): Promise<CreatedRide<RideRequestForOwner> | null>;
  update(
    rideRequestId: string,
    requesterUserId: string,
    input: RideRequestUpdateRecord,
  ): Promise<RideRequestForOwner | null>;
  /** The stored journey as contract-shaped inputs, read for requester-scoped edit validation. */
  getJourneyState(
    rideRequestId: string,
    requesterUserId: string,
  ): Promise<RideRequestJourneyState | null>;
  updateStatus(
    rideRequestId: string,
    requesterUserId: string,
    status: RideRequestStatus,
  ): Promise<RideRequestForOwner | null>;
}
