import { Router } from "express";
import {
  pitchApplicationSchema,
  pitchAvailabilitySearchQuerySchema,
  pitchBookingCreateSchema,
  pitchBookingHistoryQuerySchema,
  pitchOwnerCalendarDayQuerySchema,
  pitchOwnerCalendarMonthQuerySchema,
  pitchRentalQuoteRequestSchema,
  pitchOperationalProfileUpdateSchema,
  pitchPlaceSuggestionSchema,
  pitchResourceCreateSchema,
  pitchResourceScheduleReplaceSchema,
  pitchResourcePricingUpdateSchema,
  pitchResourceUpdateSchema,
  pitchScheduleBlockCreateSchema,
  pitchAvailabilityWatchCreateSchema,
} from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ApprovedPitchReader } from "../application/approved-pitch.reader.js";
import type { PitchOwnerService } from "../application/pitch-owner.service.js";
import type { PitchResourceService } from "../application/pitch-resource.service.js";
import { PitchResourceError } from "../application/pitch-resource.error.js";
import type { PitchScheduleService } from "../application/pitch-schedule.service.js";
import { PitchScheduleError } from "../application/pitch-schedule.error.js";
import type { PitchRateService } from "../application/pitch-rate.service.js";
import type { PitchSearchService } from "../application/pitch-search.service.js";
import { PitchRateError } from "../application/pitch-rate.error.js";
import type { PitchBookingService } from "../application/pitch-booking.service.js";
import { PitchBookingError } from "../application/pitch-booking.error.js";
import type { PitchCalendarService } from "../application/pitch-calendar.service.js";
import type { PitchAvailabilityWatchService } from "../application/pitch-availability-watch.service.js";
import { PitchAvailabilityWatchError } from "../application/pitch-availability-watch.error.js";
import { PitchCalendarError } from "../application/pitch-calendar.error.js";
import type { PitchSuggestionService } from "../application/pitch-suggestion.service.js";
import { AppError } from "../../../http/errors/app-error.js";

async function mapPitchResourceError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (
      error instanceof PitchResourceError ||
      error instanceof PitchScheduleError ||
      error instanceof PitchRateError ||
      error instanceof PitchBookingError ||
      error instanceof PitchCalendarError ||
      error instanceof PitchAvailabilityWatchError
    ) {
      throw new AppError(error.statusCode, error.code, error.message);
    }
    throw error;
  }
}

export function createPitchPublicRouter(
  reader: ApprovedPitchReader,
  search: PitchSearchService,
  bookings: PitchBookingService,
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
    "/search",
    asyncHandler(async (request, response) =>
      response.json(
        await search.search(
          pitchAvailabilitySearchQuerySchema.parse(request.query as Record<string, unknown>),
        ),
      ),
    ),
  );
  router.get(
    "/",
    asyncHandler(async (_request, response) => response.json(await reader.listApproved())),
  );
  router.get(
    "/:placeId",
    asyncHandler(async (request, response) => {
      response.json(await reader.getApproved(String(request.params.placeId)));
    }),
  );
  return router;
}

export function createPitchMemberRouter(
  suggestions: PitchSuggestionService,
  owner: PitchOwnerService,
  resources: PitchResourceService,
  schedules: PitchScheduleService,
  rates: PitchRateService,
  bookings: PitchBookingService,
  calendar: PitchCalendarService,
  availabilityWatches: PitchAvailabilityWatchService,
): Router {
  const router = Router();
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
  router.get(
    "/bookings/mine",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.listMyBookings(
            getAuth(request).userId,
            pitchBookingHistoryQuerySchema.parse(request.query as Record<string, unknown>),
          ),
        ),
      ),
    ),
  );
  router.get(
    "/bookings/:bookingId",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.getBookingForViewer(getAuth(request).userId, String(request.params.bookingId)),
        ),
      ),
    ),
  );
  router.post(
    "/bookings/:bookingId/payment-confirmation",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.confirmPaymentReceipt(getAuth(request).userId, String(request.params.bookingId)),
        ),
      ),
    ),
  );
  router.get(
    "/places/:placeId/bookings",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.listPlaceBookings(
            getAuth(request).userId,
            String(request.params.placeId),
            pitchBookingHistoryQuerySchema.parse(request.query as Record<string, unknown>),
          ),
        ),
      ),
    ),
  );
  router.post(
    "/:placeId/resources/:resourceId/bookings",
    asyncHandler(async (request, response) => {
      const result = await mapPitchResourceError(() =>
        bookings.createBooking(
          getAuth(request).userId,
          String(request.params.placeId),
          String(request.params.resourceId),
          pitchBookingCreateSchema.parse(request.body),
        ),
      );
      response.status(result.kind === "CREATED" ? 201 : 200).json(result.booking);
    }),
  );
  router.post(
    "/suggestions",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await suggestions.suggest(
            getAuth(request).userId,
            pitchPlaceSuggestionSchema.parse(request.body),
          ),
        );
    }),
  );
  router.get(
    "/:placeId/manage",
    asyncHandler(async (request, response) => {
      response.json(
        await owner.getManagementState(getAuth(request).userId, String(request.params.placeId)),
      );
    }),
  );
  router.patch(
    "/:placeId/manage",
    asyncHandler(async (request, response) => {
      response.json(
        await owner.updateApprovedProfile(
          getAuth(request).userId,
          String(request.params.placeId),
          pitchOperationalProfileUpdateSchema.parse(request.body),
        ),
      );
    }),
  );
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
  router.post(
    "/:placeId/applications",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await owner.submitRevision(
            getAuth(request).userId,
            String(request.params.placeId),
            pitchApplicationSchema.parse(request.body),
          ),
        );
    }),
  );
  return router;
}
