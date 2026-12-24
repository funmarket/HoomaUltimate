import { createHash } from "node:crypto";
import { RideError } from "../domain/ride-error.js";

/** One publish attempt: the client's key and a fingerprint of the details it was sent with. */
export type RideCreation = { readonly key: string; readonly fingerprint: string };

export type CreatedRide<T> = { readonly fingerprint: string | null; readonly ride: T };

/** A concurrent copy of the same attempt was stored first. */
export class RideCreationTakenError extends Error {}

/** Separates the attempt's key from the ride details it covers; clients without a key have no attempt. */
export function splitRideCreation<T extends { readonly idempotencyKey?: string | undefined }>(
  input: T,
): { readonly details: Omit<T, "idempotencyKey">; readonly creation: RideCreation | null } {
  const { idempotencyKey, ...details } = input;
  if (!idempotencyKey) return { details, creation: null };
  const fingerprint = createHash("sha256").update(JSON.stringify(details)).digest("hex");
  return { details, creation: { key: idempotencyKey, fingerprint } };
}

/**
 * Publishes a ride at most once per attempt. A resent attempt returns the ride already posted, before
 * validation, because the journey may no longer be valid by the time the retry arrives. The same
 * attempt with different details is refused, so a changed detail is never silently dropped.
 */
export async function createRideOnce<T>(
  creation: RideCreation | null,
  findCreated: (key: string) => Promise<CreatedRide<T> | null>,
  create: () => Promise<T>,
): Promise<T> {
  if (!creation) return create();
  const replay = async () => {
    const existing = await findCreated(creation.key);
    if (existing && existing.fingerprint !== creation.fingerprint) {
      throw new RideError(
        "RIDE_ALREADY_POSTED",
        "This ride was already posted. Open My Rides to change it.",
      );
    }
    return existing;
  };
  const existing = await replay();
  if (existing) return existing.ride;
  try {
    return await create();
  } catch (error) {
    if (!(error instanceof RideCreationTakenError)) throw error;
    const winner = await replay();
    if (!winner) throw error;
    return winner.ride;
  }
}
