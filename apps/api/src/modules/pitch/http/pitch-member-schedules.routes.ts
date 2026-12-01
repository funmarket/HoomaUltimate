import type { Router } from "express";
import {
  pitchResourceScheduleReplaceSchema,
  pitchScheduleBlockCreateSchema,
} from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchMemberRouteDependencies } from "./pitch-route-dependencies.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function registerPitchSchedulesRoutes(
  router: Router,
  { schedules }: Pick<PitchMemberRouteDependencies, "schedules">,
): void {
  router.get(
    "/:placeId/resources/:resourceId/schedule",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          schedules.listSchedule(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
          ),
        ),
      );
    }),
  );
  router.put(
    "/:placeId/resources/:resourceId/schedule",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          schedules.replaceSchedule(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
            pitchResourceScheduleReplaceSchema.parse(request.body),
          ),
        ),
      );
    }),
  );
  router.get(
    "/:placeId/resources/:resourceId/blocks",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          schedules.listBlocks(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
          ),
        ),
      );
    }),
  );
  router.post(
    "/:placeId/resources/:resourceId/blocks",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await mapPitchResourceError(() =>
            schedules.createBlock(
              getAuth(request).userId,
              String(request.params.placeId),
              String(request.params.resourceId),
              pitchScheduleBlockCreateSchema.parse(request.body),
            ),
          ),
        );
    }),
  );
  router.delete(
    "/:placeId/resources/:resourceId/blocks/:blockId",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          schedules.cancelBlock(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
            String(request.params.blockId),
          ),
        ),
      );
    }),
  );
}
