import type {
  PublicRideRequest,
  PublicRideRequestList,
  RideContext,
  RideMineListQuery,
  RideRequestCommunityFeed,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestForOwnerList,
  RideRequestStatus,
  RideRequestUpdateInput,
} from "@hooma/contracts/rides";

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
  readonly communityId: string;
  readonly viewerUserId: string;
  readonly limit: number;
  readonly cursor?: string;
}

export interface RideRequestRepository {
  listPublic(input: RideRequestListInput): Promise<PublicRideRequestList>;
  listForCommunity(input: RideCommunityRequestListInput): Promise<RideRequestCommunityFeed>;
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
  create(requesterUserId: string, input: RideRequestCreateInput): Promise<RideRequestForOwner>;
  update(
    rideRequestId: string,
    requesterUserId: string,
    input: RideRequestUpdateInput,
  ): Promise<RideRequestForOwner | null>;
  updateStatus(
    rideRequestId: string,
    requesterUserId: string,
    status: RideRequestStatus,
  ): Promise<RideRequestForOwner | null>;
}
