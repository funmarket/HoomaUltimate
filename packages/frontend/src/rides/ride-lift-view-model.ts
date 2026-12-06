import type { RideLiftResponseStatus } from "@hooma/contracts/rides";

/** The responder-facing meaning of each lift reply state. */
export const LIFT_STATUS_COPY: Record<RideLiftResponseStatus, string> = {
  PENDING: "Your lift reply is waiting for the requester.",
  ACCEPTED: "The requester accepted your lift.",
  DECLINED: "The requester chose someone else for this Ride.",
  WITHDRAWN: "You withdrew your lift reply.",
  SUPERSEDED: "This Ride request was closed or matched with another lift.",
};

export function liftReceiptHref(requestId: string): string {
  return `/rides/requests/${encodeURIComponent(requestId)}/lift`;
}
