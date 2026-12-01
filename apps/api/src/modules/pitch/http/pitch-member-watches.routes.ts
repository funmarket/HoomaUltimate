import type { Router } from "express";
import { pitchAvailabilityWatchCreateSchema } from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchMemberRouteDependencies } from "./pitch-route-dependencies.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function registerPitchWatchesRoutes(
  router: Router,
  { availabilityWatches }: Pick<PitchMemberRouteDependencies, "availabilityWatches">,
): void {
  router.post(
    "/places/:placeId/resources/:resourceId/availability-watches",
    asyncHandler(async (request, response) => {
      const result = await mapPitchResourceError(() =>
        availabilityWatches.subscribe(
          getAuth(request).userId,
          String(request.params.placeId),
          String(request.params.resourceId),
          pitchAvailabilityWatchCreateSchema.parse(request.body),
        ),
      );
      response.status(result.kind === "CREATED" ? 201 : 200).json(result);
    }),
  );
  router.delete(
    "/availability-watches/:watchId",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          availabilityWatches.cancel(getAuth(request).userId, String(request.params.watchId)),
        ),
      ),
    ),
  );
}
