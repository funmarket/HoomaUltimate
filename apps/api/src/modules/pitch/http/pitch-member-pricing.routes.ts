import type { Router } from "express";
import { pitchResourcePricingUpdateSchema } from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchMemberRouteDependencies } from "./pitch-route-dependencies.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function registerPitchPricingRoutes(
  router: Router,
  { rates }: Pick<PitchMemberRouteDependencies, "rates">,
): void {
  router.get(
    "/:placeId/resources/:resourceId/rates",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          rates.getPricing(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
          ),
        ),
      );
    }),
  );
  router.put(
    "/:placeId/resources/:resourceId/rates",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          rates.updatePricing(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
            pitchResourcePricingUpdateSchema.parse(request.body),
          ),
        ),
      );
    }),
  );
}
