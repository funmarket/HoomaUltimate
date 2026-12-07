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
  readonly desiredDepartureAt: Date;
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
  /**
   * Whether this viewer is the Request owner or the selected driver of a live selection: the response
   * is ACCEPTED and its Request is MATCHED. Anyone else, any other response and any closed Request
   * (fulfilled, cancelled, expired) is refused.
   */
  canUseCoordination(input: {
    readonly responseId: string;
    readonly viewerUserId: string;
  }): Promise<boolean>;
}
