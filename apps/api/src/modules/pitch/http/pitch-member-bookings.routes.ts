import type { Router } from "express";
import {
  pitchBookingCancelSchema,
  pitchBookingCreateSchema,
  pitchBookingHistoryQuerySchema,
  pitchPlaceBookingQuerySchema,
} from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchMemberRouteDependencies } from "./pitch-route-dependencies.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function registerPitchBookingsRoutes(
  router: Router,
  { bookings }: Pick<PitchMemberRouteDependencies, "bookings">,
): void {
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
    "/bookings/standing",
    asyncHandler(async (request, response) =>
      response.json(await bookings.getCustomerStanding(getAuth(request).userId)),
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
  router.post(
    "/bookings/:bookingId/confirmation",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.confirmBooking(getAuth(request).userId, String(request.params.bookingId)),
        ),
      ),
    ),
  );
  router.post(
    "/bookings/:bookingId/cancellation",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.cancelBooking(
            getAuth(request).userId,
            String(request.params.bookingId),
            pitchBookingCancelSchema.parse(request.body ?? {}),
          ),
        ),
      ),
    ),
  );
  router.post(
    "/bookings/:bookingId/no-show",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.markNoShow(getAuth(request).userId, String(request.params.bookingId)),
        ),
      ),
    ),
  );
  router.delete(
    "/bookings/:bookingId/no-show",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.withdrawNoShow(getAuth(request).userId, String(request.params.bookingId)),
        ),
      ),
    ),
  );
  router.get(
    "/places/:placeId/bookings/awaiting-count",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          bookings.countAwaitingPlaceBookings(
            getAuth(request).userId,
            String(request.params.placeId),
          ),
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
            pitchPlaceBookingQuerySchema.parse(request.query as Record<string, unknown>),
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
}
