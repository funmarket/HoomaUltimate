import type { Prisma } from "@hooma/database";

/**
 * Places-owned port: Place archive and venue time-zone changes must not strand a customer's
 * reservation. A product domain that books against a Place provides the implementation; Places
 * calls it inside its own transaction, after locking the Place row, and owns the decision.
 */
export interface PlaceReservationGuard {
  /**
   * Serializes with that domain's booking creation, then reports whether any reservation for the
   * Place has not yet ended. The lock lasts until the caller's transaction ends.
   */
  lockAndHasUnendedReservations(tx: Prisma.TransactionClient, placeId: string): Promise<boolean>;
}
