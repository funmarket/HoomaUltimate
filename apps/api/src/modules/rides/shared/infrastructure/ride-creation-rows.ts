import { Prisma } from "@hooma/database";
import { RideCreationTakenError, type RideCreation } from "../application/ride-create-once.js";

export function rideCreationData(creation: RideCreation | null | undefined) {
  return {
    creationKey: creation?.key ?? null,
    creationFingerprint: creation?.fingerprint ?? null,
  };
}

/** Reports the unique creation key losing to a concurrent copy; every other failure passes through. */
export async function claimRideCreation<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002" &&
      String(error.meta?.target).includes("creationKey")
    ) {
      throw new RideCreationTakenError("Ride creation key already used", { cause: error });
    }
    throw error;
  }
}
