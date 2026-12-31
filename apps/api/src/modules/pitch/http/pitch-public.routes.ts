import { Router } from "express";
import { placeSubmissionOriginSchema } from "@hooma/contracts/places";
import {
  pitchAvailabilitySearchQuerySchema,
  pitchOwnerCalendarDayQuerySchema,
  pitchRentalQuoteRequestSchema,
} from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { ApprovedPitchReader } from "../application/approved-pitch.reader.js";
import type { PitchSearchService } from "../application/pitch-search.service.js";
import type { PitchBookingService } from "../application/pitch-booking.service.js";
import type { PitchCalendarService } from "../application/pitch-calendar.service.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function createPitchPublicRouter(
  reader: ApprovedPitchReader,
  search: PitchSearchService,
  bookings: PitchBookingService,
  calendar: PitchCalendarService,
): Router {
  const router = Router();
  router.post(
    "/:placeId/resources/:resourceId/quote",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.getQuote(
            String(request.params.placeId),
            String(request.params.resourceId),
            pitchRentalQuoteRequestSchema.parse(request.body),
          ),
        ),
      ),
    ),
  );
  router.get(
    "/:placeId/resources/:resourceId/calendar/month",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          calendar.getPublicMonth(
            String(request.params.placeId),
            String(request.params.resourceId),
            request.query as Record<string, unknown>,
          ),
        ),
      ),
    ),
  );
  router.get(
    "/:placeId/resources/:resourceId/calendar/day",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          calendar.getPublicDay(
            String(request.params.placeId),
            String(request.params.resourceId),
            pitchOwnerCalendarDayQuerySchema.parse(request.query as Record<string, unknown>),
          ),
        ),
      ),
    ),
  );
  router.get(
    "/search",
    asyncHandler(async (request, response) =>
      response.json(
        await search.search(
          pitchAvailabilitySearchQuerySchema.parse(request.query as Record<string, unknown>),
        ),
      ),
    ),
  );
  router.post(
    "/search",
    asyncHandler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      return response.json(
        await search.search(pitchAvailabilitySearchQuerySchema.parse(request.body)),
      );
    }),
  );
  router.get(
    "/",
    asyncHandler(async (request, response) =>
      response.json(
        await reader.listApproved(
          placeSubmissionOriginSchema.optional().parse(request.query.submissionOrigin),
        ),
      ),
    ),
  );
  router.get(
    "/:placeId",
    asyncHandler(async (request, response) => {
      response.json(await reader.getApproved(String(request.params.placeId)));
    }),
  );
  return router;
}
