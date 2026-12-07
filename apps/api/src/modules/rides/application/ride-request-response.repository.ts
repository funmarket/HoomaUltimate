import type {
  RideEndpointPolicy,
  RideMatchDayLeg,
  RideRequestStatus,
} from "@hooma/contracts/rides";
import type {
  RideMineResponseList,
  RideMineResponseListQuery,
  RideRequestResponse,
  RideRequestResponseOwnerListQuery,
} from "@hooma/contracts/ride-request-responses";

/** What a response needs to know about its Request. Contains no pickup or coordinates. */
export interface RideRespondableRequest {
  readonly id: string;
  readonly requesterUserId: string;
  readonly status: RideRequestStatus;
  readonly expiresAt: Date;
  readonly audienceScope: "GLOBAL" | "COMMUNITY";
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly endpointPolicy: RideEndpointPolicy | null;
}

/** A response with its driver identity, for the Request owner's read. */
export interface RideRequestResponseRecord extends RideRequestResponse {
  readonly driverUserId: string;
}

export interface RideRequestResponsePage {
  readonly items: readonly RideRequestResponseRecord[];
  readonly nextCursor: string | null;
}

export interface RideRequestResponseRepository {
  /**
   * Whether the driver and the requester are both active members of at least one of the same active
   * Communities the Request targets (separate targeted Communities do not count).
   */
  hasSharedCommunityAudience(input: {
    readonly rideRequestId: string;
    readonly requesterUserId: string;
    readonly driverUserId: string;
  }): Promise<boolean>;
  getRespondableRequest(rideRequestId: string): Promise<RideRespondableRequest | null>;
  getForDriver(rideRequestId: string, driverUserId: string): Promise<RideRequestResponse | null>;
  /** One cursor page, oldest first. Null when the actor does not own the Request. */
  listForRequester(
    rideRequestId: string,
    requesterUserId: string,
    query: RideRequestResponseOwnerListQuery,
  ): Promise<RideRequestResponsePage | null>;
  listForDriver(
    driverUserId: string,
    query: RideMineResponseListQuery,
  ): Promise<RideMineResponseList>;
  /**
   * Saves the driver's response under the Request lock, rechecking OPEN state and expiry with
   * fresh time. An existing response is returned unchanged. Throws RideError when not allowed.
   */
  submit(input: {
    readonly rideRequestId: string;
    readonly driverUserId: string;
  }): Promise<RideRequestResponse>;
  /**
   * Under the Request lock: ACCEPTED records the selected driver, rejects every competing OFFERED
   * response and sets the Request to MATCHED in one transaction; REJECTED changes only the response.
   * Throws RideError when the actor, Request state or response state does not allow it.
   */
  decide(input: {
    readonly rideRequestId: string;
    readonly responseId: string;
    readonly requesterUserId: string;
    readonly decision: "ACCEPTED" | "REJECTED";
  }): Promise<RideRequestResponse>;
}
