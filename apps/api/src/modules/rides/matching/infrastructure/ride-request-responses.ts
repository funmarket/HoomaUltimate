import type { RequestResponses } from "../../requests/infrastructure/request-responses.js";

export const requestResponses: RequestResponses = {
  async revokeSharedPickup(tx, rideRequestId) {
    await tx.rideRequestDriverResponse.updateMany({
      where: { rideRequestId, meetingPointSharedAt: { not: null } },
      data: { meetingPointSharedAt: null },
    });
  },

  async hasSelectedDriver(tx, rideRequestId) {
    const selected = await tx.rideRequestDriverResponse.count({
      where: { rideRequestId, status: "ACCEPTED" },
    });
    return selected > 0;
  },

  async driversToNotify(tx, rideRequestId, outcome) {
    const drivers = await tx.rideRequestDriverResponse.findMany({
      where: {
        rideRequestId,
        status: { in: outcome === "CANCELLED" ? ["OFFERED", "ACCEPTED"] : ["ACCEPTED"] },
      },
      select: { driverUserId: true },
    });
    return drivers.map(({ driverUserId }) => driverUserId);
  },
};
