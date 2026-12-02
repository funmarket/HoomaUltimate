import type { Router } from "express";
import { pitchBookingCreateSchema, pitchBookingHistoryQuerySchema } from "@hooma/contracts/pitch";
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
}
