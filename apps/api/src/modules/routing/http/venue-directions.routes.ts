import { Router } from "express";
import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { drivingDirectionsInputSchema } from "@hooma/contracts/geolocation";
import { asyncHandler } from "../../../http/middleware/async-handler.js";

/** The two reads a domain exposes for its own authorized venue. */
export interface VenueDirectionsReads {
  getVenue(venueId: string): Promise<DirectionsVenue | null>;
  getDrivingDirections(
    venueId: string,
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ): Promise<DrivingDirectionsResult>;
}

/** Public: a venue read for a venue whose saved location is already public Place data. */
export function createVenueDirectionsPublicRouter(
  directions: Pick<VenueDirectionsReads, "getVenue">,
  venueParam: string,
): Router {
  const router = Router();
  router.get(
    `/:${venueParam}/directions-venue`,
    asyncHandler(async (request, response) => {
      response.set("cache-control", "no-store");
      response.json(await directions.getVenue(String(request.params[venueParam])));
    }),
  );
  return router;
}

/** Member only: the caller's own origin is private and is never stored or logged. */
export function createVenueDirectionsMemberRouter(
  directions: Pick<VenueDirectionsReads, "getDrivingDirections">,
  venueParam: string,
): Router {
  const router = Router();
  router.post(
    `/:${venueParam}/driving-directions`,
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      const { origin } = drivingDirectionsInputSchema.parse(request.body);
      const controller = new AbortController();
      const cancel = () => controller.abort();
      response.once("close", cancel);
      try {
        const result = await directions.getDrivingDirections(
          String(request.params[venueParam]),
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
