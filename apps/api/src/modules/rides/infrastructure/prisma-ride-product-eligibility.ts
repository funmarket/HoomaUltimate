import { rideProducts, rideV2TripInputSchema } from "@hooma/contracts/ride-products";
import { Prisma, type PrismaClient } from "@hooma/database";
import { lockRideMatchReference } from "../../events/infrastructure/prisma-event.repository.js";
import { lockCanonicalDestination } from "../../places/infrastructure/prisma-football-venue.reader.js";
import { RideError } from "../domain/ride-error.js";
import type { RideV2EligibilityFacts } from "../domain/ride-product-eligibility.js";

export async function resolveRideProductFacts(
  tx: Prisma.TransactionClient,
  viewerUserId: string,
  command: unknown,
): Promise<RideV2EligibilityFacts> {
  const parsed = rideV2TripInputSchema.safeParse(command);
  if (!parsed.success || parsed.data.destination.type !== "PLACE") return {};
  const trip = parsed.data;
  const rules = rideProducts[trip.productId];
  // Ride (on update) → Event → Place → capabilities. Event management already
  // locks Event before its visibility rows; Place moderation locks Place first.
  const match = trip.matchEventId
    ? await lockRideMatchReference(tx, trip.matchEventId, viewerUserId)
    : null;
  const place = await lockCanonicalDestination(
    tx,
    parsed.data.destination.placeId,
    rules.destination === "FOOTBALL_VENUE",
  );
  return { ...place, match };
}

/** A stable snapshot prevents an entitlement inserted after the locks from
 * being used without itself being locked. Retry only an aborted transaction. */
export async function inRideProductTransaction<T>(
  db: PrismaClient,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(run, {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
      // Prisma translates ORM write conflicts to P2034; raw row locks report
      // SQLSTATE via P2010. Neither code can signal a successful commit.
      const retry =
        error.code === "P2034" ||
        (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code)));
      if (!retry) throw error;
    }
  }
  throw new RideError(
    "RIDE_PRODUCT_WRITE_CONFLICT",
    "Ride data changed concurrently; retry the operation",
  );
}
