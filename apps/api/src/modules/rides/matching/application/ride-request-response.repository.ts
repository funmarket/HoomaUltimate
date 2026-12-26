import type {
  RideEndpointPolicy,
  RideMatchDayLeg,
  RideRequestAudienceScope,
  RideRequestStatus,
  RideTeams,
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
  readonly audienceScope: RideRequestAudienceScope;
  readonly invitedDriverUserId: string | null;
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly endpointPolicy: RideEndpointPolicy | null;
  readonly teams: RideTeams | null;
}

/** A response with its driver identity, for the Request owner's read. */
export interface RideRequestResponseRecord extends RideRequestResponse {
  readonly driverUserId: string;
}

/** The owner's saved private pickup, only as the selected driver may read it while shared. */
export interface RideSharedPickup {
  readonly label: string;
  readonly latitude: number;
  readonly longitude: number;
  /**
   * The existing `meetingPointSharedAt` of the live share. A revoke clears it and a new share sets a
   * new instant, so it identifies one consent grant. Server-internal: never part of a client read.
   */
  readonly sharedAt: Date;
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
   * Under the Request lock: the owner shares (needs a live selection and a saved pickup) or revokes the
   * saved private pickup for the selected driver. Accepting never shares. Revoking is always allowed.
   */
  setMeetingPointShared(input: {
    readonly rideRequestId: string;
    readonly responseId: string;
    readonly requesterUserId: string;
    readonly shared: boolean;
  }): Promise<RideRequestResponse>;
  /**
   * Under the Request lock, only while the selection is live (response ACCEPTED on a MATCHED Request): the
   * selected driver or the Request owner sets or clears their own pickup confirmation. A set never
   * overwrites the party's first instant; a clear touches only the caller's side. Otherwise refused.
   */
  setPickupConfirmation(input: {
    readonly rideRequestId: string;
    readonly responseId: string;
    readonly actorUserId: string;
    readonly confirmed: boolean;
  }): Promise<RideRequestResponse>;
  /**
   * The saved pickup for the selected driver, in one consistent snapshot, only while the response is
   * ACCEPTED, the Request is MATCHED and the owner's share is live. Otherwise null.
   */
  getSharedPickup(input: {
    readonly rideRequestId: string;
    readonly driverUserId: string;
  }): Promise<RideSharedPickup | null>;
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
