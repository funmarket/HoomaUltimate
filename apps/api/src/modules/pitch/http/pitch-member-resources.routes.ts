import type { Router } from "express";
import { pitchResourceCreateSchema, pitchResourceUpdateSchema } from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchMemberRouteDependencies } from "./pitch-route-dependencies.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function registerPitchResourcesRoutes(
  router: Router,
  { resources }: Pick<PitchMemberRouteDependencies, "resources">,
): void {
  router.get(
    "/:placeId/resources",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          resources.listResources(getAuth(request).userId, String(request.params.placeId)),
        ),
      );
    }),
  );
  router.post(
    "/:placeId/resources",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await mapPitchResourceError(() =>
            resources.createResource(
              getAuth(request).userId,
              String(request.params.placeId),
              pitchResourceCreateSchema.parse(request.body),
            ),
          ),
        );
    }),
  );
  router.patch(
    "/:placeId/resources/:resourceId",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          resources.updateResource(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
            pitchResourceUpdateSchema.parse(request.body),
          ),
        ),
      );
    }),
  );
  router.delete(
    "/:placeId/resources/:resourceId",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          resources.archiveResource(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
          ),
        ),
      );
    }),
  );
}
