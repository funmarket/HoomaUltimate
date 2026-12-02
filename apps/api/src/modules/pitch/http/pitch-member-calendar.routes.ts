import type { Router } from "express";
import {
  pitchOwnerCalendarDayQuerySchema,
  pitchOwnerCalendarMonthQuerySchema,
} from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchMemberRouteDependencies } from "./pitch-route-dependencies.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function registerPitchCalendarRoutes(
  router: Router,
  { calendar }: Pick<PitchMemberRouteDependencies, "calendar">,
): void {
  router.get(
    "/places/:placeId/resources/:resourceId/calendar/month",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          calendar.getMonth(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
            pitchOwnerCalendarMonthQuerySchema.parse(request.query as Record<string, unknown>),
          ),
        ),
      ),
    ),
  );
  router.get(
    "/places/:placeId/resources/:resourceId/calendar/day",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          calendar.getDay(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
            pitchOwnerCalendarDayQuerySchema.parse(request.query as Record<string, unknown>),
          ),
        ),
      ),
    ),
  );
}
