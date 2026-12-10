import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { PitchBookingShareService } from "../application/pitch-booking-share.service.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

/** Guest-readable preview of a shared reservation; the token is the only credential. */
export function createPitchSharePublicRouter(shares: PitchBookingShareService): Router {
  const router = Router();
  router.get(
    "/shares/:token",
    asyncHandler(async (request, response) => {
      const shared = await mapPitchResourceError(() =>
        shares.getSharedBooking(String(request.params.token)),
      );
      response
        .setHeader("Cache-Control", "no-store")
        .setHeader("Referrer-Policy", "no-referrer")
        .json(shared);
    }),
  );
  return router;
}
