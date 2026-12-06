import type { RideLiftResponseStatus } from "@hooma/contracts/rides";
import type { RideErrorCode } from "../domain/ride-error.js";

export type RideLiftAudienceScope = "GLOBAL" | "COMMUNITY" | "ATHLETES_COMMUNITY";

/** The request facts lift responses need. Audience targets are Ride-owned identifiers only. */
export interface RideLiftRequestGate {
  readonly id: string;
  readonly requesterUserId: string;
  readonly status: "OPEN" | "MATCHED" | "COMPLETED" | "CANCELLED" | "EXPIRED";
  readonly expiresAt: Date;
  readonly audienceScope: RideLiftAudienceScope;
  readonly communityIds: readonly string[];
  readonly athletesCommunityIds: readonly string[];
}

export interface RideLiftResponseRecord {
  readonly id: string;
  readonly rideRequestId: string;
  readonly responderUserId: string;
  readonly status: RideLiftResponseStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly resolvedAt: Date | null;
}

export type RideLiftCreateResult =
  | { readonly ok: true; readonly response: RideLiftResponseRecord }
  | { readonly ok: false; readonly code: "RIDE_LIFT_RESPONSE_EXISTS" };

export type RideLiftResolveResult =
  | { readonly ok: true; readonly response: RideLiftResponseRecord }
  | { readonly ok: false; readonly code: RideErrorCode };

export interface RideLiftResponseRepository {
  findRequestGate(rideRequestId: string): Promise<RideLiftRequestGate | null>;
  /** Subset of the given HOOMA community IDs where the user is an active member of an active community. */
  activeCommunityIds(userId: string, communityIds: readonly string[]): Promise<string[]>;
  /** Subset of the given Athletes community IDs where the user is an active member of an active community. */
  activeAthletesCommunityIds(
    userId: string,
    athletesCommunityIds: readonly string[],
  ): Promise<string[]>;
  findResponseByResponder(
    rideRequestId: string,
    responderUserId: string,
  ): Promise<RideLiftResponseRecord | null>;
  findResponseById(
    rideRequestId: string,
    responseId: string,
  ): Promise<RideLiftResponseRecord | null>;
  listResponses(rideRequestId: string): Promise<RideLiftResponseRecord[]>;
  createPending(rideRequestId: string, responderUserId: string): Promise<RideLiftCreateResult>;
  withdrawPending(rideRequestId: string, responderUserId: string): Promise<RideLiftResolveResult>;
  /**
   * Owner decision on one response. ACCEPT also moves the request to MATCHED and supersedes
   * the other pending responses in the same transaction, after locking the request row.
   */
  resolveForOwner(input: {
    readonly rideRequestId: string;
    readonly ownerUserId: string;
    readonly responseId: string;
    readonly action: "ACCEPT" | "DECLINE";
    readonly now: Date;
  }): Promise<RideLiftResolveResult>;
}
