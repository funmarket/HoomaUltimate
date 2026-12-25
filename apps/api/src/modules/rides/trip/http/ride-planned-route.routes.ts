import { Router } from "express";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RidePlannedRouteService } from "../application/ride-planned-route.service.js";

/** Member only, private and no-store: the Offer owner's own planned route. No client coordinates. */
export function createRidePlannedRouteRouter(service: RidePlannedRouteService): Router {
  const router = Router();
  router.post(
    "/offers/:offerId/planned-route",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      const controller = new AbortController();
      const cancel = () => controller.abort();
      response.once("close", cancel);
      try {
        const result = await service.getPlannedRoute(
          getAuth(request).userId,
          String(request.params.offerId),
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
