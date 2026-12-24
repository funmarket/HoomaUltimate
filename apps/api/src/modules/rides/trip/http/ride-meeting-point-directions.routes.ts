import { Router } from "express";
import { drivingDirectionsInputSchema } from "@hooma/contracts/geolocation";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RideMeetingPointDirectionsService } from "../application/ride-meeting-point-directions.service.js";

/** Member only, private and no-store: a participant's own route to their participation's meeting point. */
export function createRideMeetingPointDirectionsRouter(
  service: RideMeetingPointDirectionsService,
): Router {
  const router = Router();
  const path = "/participations/:participationId/meeting-point/directions";
  router.get(
    path,
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.getVenue(getAuth(request).userId, String(request.params.participationId)),
      );
    }),
  );
  router.post(
    path,
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      const { origin } = drivingDirectionsInputSchema.parse(request.body);
      const controller = new AbortController();
      const cancel = () => controller.abort();
      response.once("close", cancel);
      try {
        const result = await service.getDrivingDirections(
          getAuth(request).userId,
          String(request.params.participationId),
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
