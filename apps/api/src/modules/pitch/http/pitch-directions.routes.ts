import { Router } from "express";
import { drivingDirectionsInputSchema } from "@hooma/contracts/geolocation";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { PitchDirectionsService } from "../application/pitch-directions.service.js";

/** Public: an approved Pitch venue's saved location is already public Place data. */
export function createPitchDirectionsPublicRouter(directions: PitchDirectionsService): Router {
  const router = Router();
  router.get(
    "/:placeId/directions-venue",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "no-store");
      response.json(await directions.getVenue(String(request.params.placeId)));
    }),
  );
  return router;
}

/** Member only: the caller's own origin is private and is never stored or logged. */
export function createPitchDirectionsMemberRouter(directions: PitchDirectionsService): Router {
  const router = Router();
  router.post(
    "/:placeId/driving-directions",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      const { origin } = drivingDirectionsInputSchema.parse(request.body);
      const controller = new AbortController();
      const cancel = () => controller.abort();
      response.once("close", cancel);
      try {
        const result = await directions.getDrivingDirections(
          String(request.params.placeId),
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
