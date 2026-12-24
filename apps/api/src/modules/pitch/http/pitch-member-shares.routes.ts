import type { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchMemberRouteDependencies } from "./pitch-route-dependencies.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function registerPitchSharesRoutes(
  router: Router,
  { shares }: Pick<PitchMemberRouteDependencies, "shares">,
): void {
  router.get(
    "/bookings/:bookingId/share",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          shares.getShareStatus(getAuth(request).userId, String(request.params.bookingId)),
        ),
      ),
    ),
  );
  router.post(
    "/bookings/:bookingId/share",
    asyncHandler(async (request, response) => {
      const created = await mapPitchResourceError(() =>
        shares.createShare(getAuth(request).userId, String(request.params.bookingId)),
      );
      response.setHeader("Cache-Control", "no-store").status(201).json(created);
    }),
  );
  router.delete(
    "/bookings/:bookingId/share",
    asyncHandler(async (request, response) => {
      await mapPitchResourceError(() =>
        shares.revokeShare(getAuth(request).userId, String(request.params.bookingId)),
      );
      response.status(204).end();
    }),
  );
}
