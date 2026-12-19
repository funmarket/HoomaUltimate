import { RideError } from "../domain/ride-error.js";
import { RidePolicyError } from "../domain/ride-policy.js";

/** Maps a domain policy refusal to the Ride application error; other failures pass through. */
export async function withRidePolicy<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof RidePolicyError) {
      throw new RideError(error.code, error.message);
    }
    throw error;
  }
}
