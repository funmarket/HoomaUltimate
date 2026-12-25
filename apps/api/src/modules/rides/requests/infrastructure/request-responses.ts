import type { Prisma } from "@hooma/database";

/**
 * What a Request needs from the drivers who answered it. Requests own no response rows: matching
 * implements this and runs it inside the Request's own transaction.
 */
export interface RequestResponses {
  /** Ends every driver's access to the private pickup. */
  revokeSharedPickup(tx: Prisma.TransactionClient, rideRequestId: string): Promise<void>;
  hasSelectedDriver(tx: Prisma.TransactionClient, rideRequestId: string): Promise<boolean>;
  /** The drivers who must hear that the Request was cancelled or completed. */
  driversToNotify(
    tx: Prisma.TransactionClient,
    rideRequestId: string,
    outcome: "CANCELLED" | "COMPLETED",
  ): Promise<readonly string[]>;
}
