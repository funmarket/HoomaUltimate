import type {
  PublicRideRequest,
  PublicRideRequestList,
  RideContext,
  RideMineListQuery,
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
} from "@hooma/contracts/rides";

/** Create input after the service has resolved the pickup to its private location. */
export type RideRequestCreateRecord = Omit<
  RideRequestCreateInput,
  "pickupLocation" | "matchDayLeg" | "endpointPolicy"
> & {
  /** Exact Athletes targets resolved and eligibility-checked by the service; present only for ATHLETES_COMMUNITY audiences. */
  readonly athletesCommunityIds?: readonly string[] | undefined;
  readonly pickupLocation?: RidePrivateLocation | null | undefined;
  readonly matchDayLeg?: RideMatchDayLeg | null | undefined;
  readonly endpointPolicy?: RideEndpointPolicy | null | undefined;
  readonly pickupPlaceId?: string | null | undefined;
  readonly pickupEventId?: string | null | undefined;
};

export type RideRequestUpdateRecord = Omit<RideRequestUpdateInput, "pickupLocation"> & {
  /** Exact Athletes targets resolved and eligibility-checked by the service; present only for ATHLETES_COMMUNITY audiences. */
  readonly athletesCommunityIds?: readonly string[] | undefined;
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

export interface RideAthletesCommunityRequestListInput {
  readonly athletesCommunityId: string;
  readonly viewerUserId: string;
  readonly limit: number;
  readonly cursor?: string;
}

export interface RideWhistleContextRecord {
  readonly requesterUserId: string;
}

export interface RideCommunityRequestListInput {
  readonly communityId: string;
  readonly viewerUserId: string;
  readonly limit: number;
  readonly cursor?: string;
}

export interface RideRequestRepository {
  listPublic(input: RideRequestListInput): Promise<PublicRideRequestList>;
  listForCommunity(input: RideCommunityRequestListInput): Promise<RideRequestCommunityFeed>;
  listForAthletesCommunity(
    input: RideAthletesCommunityRequestListInput,
  ): Promise<RideRequestCommunityFeed>;
  getForAthletesCommunity(input: {
    readonly athletesCommunityId: string;
    readonly viewerUserId: string;
    readonly rideRequestId: string;
  }): Promise<PublicRideRequest | null>;
  listForRequester(
    requesterUserId: string,
    input: RideMineListQuery,
  ): Promise<RideRequestForOwnerList>;
  getPublic(rideRequestId: string): Promise<PublicRideRequest | null>;
  getForCommunity(input: {
    readonly communityId: string;
    readonly viewerUserId: string;
    readonly rideRequestId: string;
  }): Promise<PublicRideRequest | null>;
  getCommunityWhistleContext(input: {
    readonly viewerUserId: string;
    readonly rideRequestId: string;
  }): Promise<RideWhistleContextRecord | null>;
  getForRequester(
    rideRequestId: string,
    requesterUserId: string,
  ): Promise<RideRequestForOwner | null>;
  create(requesterUserId: string, input: RideRequestCreateRecord): Promise<RideRequestForOwner>;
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
