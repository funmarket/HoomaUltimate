import { Router } from "express";
import { drivingDirectionsInputSchema } from "@hooma/contracts/geolocation";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import type {
  RideDirectionsService,
  RideDirectionsTarget,
} from "../application/ride-directions.service.js";

const targets: ReadonlyArray<readonly [string, RideDirectionsTarget["kind"]]> = [
  ["offers", "offer"],
  ["requests", "request"],
];

/** Public: a Ride's confirmed destination point is already public map data. */
export function createRideDirectionsPublicRouter(directions: RideDirectionsService): Router {
  const router = Router();
  for (const [segment, kind] of targets) {
    router.get(
      `/${segment}/:id/directions-venue`,
      asyncHandler(async (request, response) => {
        response.set("cache-control", "no-store");
        response.json(await directions.getVenue({ kind, id: String(request.params.id) }));
      }),
    );
  }
  return router;
}

/** Member only: the caller's own origin is private and is never stored or logged. */
export function createRideDirectionsMemberRouter(directions: RideDirectionsService): Router {
  const router = Router();
  for (const [segment, kind] of targets) {
    router.post(
      `/${segment}/:id/driving-directions`,
      asyncHandler(async (request, response) => {
        response.set("cache-control", "private, no-store");
        const { origin } = drivingDirectionsInputSchema.parse(request.body);
        const controller = new AbortController();
        const cancel = () => controller.abort();
        response.once("close", cancel);
        try {
          const result = await directions.getDrivingDirections(
            { kind, id: String(request.params.id) },
            origin,
            controller.signal,
          );
          if (!controller.signal.aborted) response.json(result);
        } finally {
          response.off("close", cancel);
        }
      }),
    );
  }
  return router;
}
