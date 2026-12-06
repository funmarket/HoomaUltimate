import type { RideLiftResponseReceipt, RideLiftResponseStatus } from "@hooma/contracts/rides";
import type { RideErrorCode } from "../domain/ride-error.js";

export interface RideLiftResponseRecord {
  readonly id: string;
  readonly rideRequestId: string;
  readonly responderUserId: string;
  readonly status: RideLiftResponseStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly resolvedAt: Date | null;
}

/** Every write returns either the stored response or one explicit domain failure code. */
export type RideLiftWriteResult =
  | { readonly ok: true; readonly response: RideLiftResponseRecord }
  | { readonly ok: false; readonly code: RideErrorCode };

/**
 * Persistence port for Ride lift responses. Every write re-checks request state, expiry and the
 * audience inside the same transaction that locks the Ride request row, so no earlier service
 * check can go stale between the check and the commit.
 */
export interface RideLiftResponseRepository {
  /** The request owner, or null when the request does not exist. */
  findRequestOwner(rideRequestId: string): Promise<string | null>;
  /** Re-checked visibility of a request to a viewer, using the Ride audience authority. */
  canViewerSeeRequest(rideRequestId: string, viewerUserId: string): Promise<boolean>;
  findResponseByResponder(
    rideRequestId: string,
    responderUserId: string,
  ): Promise<RideLiftResponseRecord | null>;
  listResponses(rideRequestId: string): Promise<RideLiftResponseRecord[]>;
  createPending(input: {
    readonly rideRequestId: string;
    readonly responderUserId: string;
    readonly now: Date;
  }): Promise<RideLiftWriteResult>;
  withdrawPending(rideRequestId: string, responderUserId: string): Promise<RideLiftWriteResult>;
  resolveForOwner(input: {
    readonly rideRequestId: string;
    readonly ownerUserId: string;
    readonly responseId: string;
    readonly action: "ACCEPT" | "DECLINE";
    readonly now: Date;
  }): Promise<RideLiftWriteResult>;
  /** The responder's receipt for one request, or null when no visible reply exists. */
  findReceipt(
    responderUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseReceipt | null>;
  /** The responder's own replies, newest first, limited to requests still visible to them. */
  listReceipts(responderUserId: string, limit: number): Promise<RideLiftResponseReceipt[]>;
}
