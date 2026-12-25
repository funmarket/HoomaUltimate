import { RIDE_DRIVER_REGISTRATION_SLOTS, RIDE_DRIVER_SAFETY_VERSION } from "@hooma/contracts/rides";
import type { PrismaClient } from "@hooma/database";

/** A finished Driver Card for a test driver: vehicle, agreement and the six registration photos. */
export async function seedDriverCard(db: PrismaClient, userId: string): Promise<void> {
  await db.rideDriverProfile.create({
    data: {
      userId,
      vehicleMake: "Peugeot",
      vehicleModel: "308",
      vehicleYear: 2021,
      vehicleColor: "White",
      registrationCountry: "TN",
      registrationPlate: "TEST 2048",
      contactPhone: "+21620000000",
      safetyAgreementVersion: RIDE_DRIVER_SAFETY_VERSION,
      safetyAcceptedAt: new Date(),
      registrationPhotos: {
        create: RIDE_DRIVER_REGISTRATION_SLOTS.map((slot) => ({
          slot,
          mediaId: `${userId}-${slot}`,
          objectKey: `test/${userId}/${slot}`,
          sizeBytes: 1,
        })),
      },
    },
  });
}
