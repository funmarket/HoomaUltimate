import { Router } from "express";
import { drivingDirectionsInputSchema } from "@hooma/contracts/geolocation";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RidePickupDirectionsService } from "../application/ride-pickup-directions.service.js";

/** Member only, private and no-store: the selected driver's own route to the owner's shared pickup. */
export function createRidePickupDirectionsRouter(service: RidePickupDirectionsService): Router {
  const router = Router();
  router.get(
    "/requests/:requestId/shared-pickup/directions",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.getVenue(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );
  router.post(
    "/requests/:requestId/shared-pickup/directions",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      const { origin } = drivingDirectionsInputSchema.parse(request.body);
      const controller = new AbortController();
      const cancel = () => controller.abort();
      response.once("close", cancel);
      try {
        const result = await service.getDrivingDirections(
          getAuth(request).userId,
          String(request.params.requestId),
          origin,
          controller.signal,
        );
        if (!controller.signal.aborted) response.json(result);
      } finally {
        response.off("close", cancel);
      }
    }),
  );
  return router;
}
