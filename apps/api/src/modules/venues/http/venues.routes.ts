import { z } from "zod";
import { Router, type Request, type Response } from "express";
import {
  venueAvailabilityQuerySchema,
  venueAvailabilityDaysQuerySchema,
  venueBookingInputSchema,
  venueBookingQuerySchema,
  venueBookingRequestInputSchema,
  venueExtensionPreviewSchema,
  venueBookingRequestUpdateSchema,
  venueBookingUpdateSchema,
  venueBrowseQuerySchema,
  venueListingCreateSchema,
  venueHostDecisionSchema,
  venueListingUpdateSchema,
  venueManagementQuerySchema,
  venuePlaceResourcesQuerySchema,
  venueKindSchema,
  venueQuoteInputSchema,
  venueOpenMatchUpdateSchema,
  venueOpenMatchJoinSchema,
  venueOpenMatchShareSchema,
  venueOpenMatchInviteSchema,
  venueOpenMatchGroupQuerySchema,
  venueCreditDateSchema,
  venueCreditReserveSchema,
  venueGymVisitSchema,
} from "@hooma/contracts/venues";
import { AppError } from "../../../http/errors/app-error.js";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { VenuesService } from "../application/venues.service.js";
import { VenueError } from "../domain/venue-error.js";

function venueHandler(handler: (request: Request, response: Response) => Promise<unknown>) {
  return asyncHandler(async (request, response) => {
    response.set("Cache-Control", "private, no-store");
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof VenueError)
        throw new AppError(error.statusCode, error.code, error.message);
      throw error;
    }
  });
}

export function createVenuesPublicRouter(service: VenuesService): Router {
  const router = Router();
  router.get(
    "/",
    venueHandler(async (request, response) =>
      response.json(await service.browse(venueBrowseQuerySchema.parse(request.query))),
    ),
  );
  router.get(
    "/:listingId/availability",
    venueHandler(async (request, response) => {
      const query = venueAvailabilityQuerySchema.parse(request.query);
      const slots = await service.availability(String(request.params.listingId), query);
      response.json({ slots });
    }),
  );
  router.get(
    "/:listingId/availability-days",
    venueHandler(async (request, response) => {
      const dates = await service.availabilityDays(
        String(request.params.listingId),
        venueAvailabilityDaysQuerySchema.parse(request.query),
      );
      response.json({ dates });
    }),
  );
  router.get(
    "/:listingId/open-matches",
    venueHandler(async (request, response) =>
      response.json(await service.openMatches(String(request.params.listingId))),
    ),
  );
  router.post(
    "/:listingId/quote",
    venueHandler(async (request, response) => {
      const quote = await service.quote(
        String(request.params.listingId),
        venueQuoteInputSchema.parse(request.body),
      );
      response.json({ quote });
    }),
  );
  router.get(
    "/:listingId",
    venueHandler(async (request, response) =>
      response.json({ listing: await service.detail(String(request.params.listingId)) }),
    ),
  );
  return router;
}

export function createVenuesMemberRouter(service: VenuesService): Router {
  const router = Router();
  router.get(
    "/places",
    venueHandler(async (request, response) => {
      const { after, kind, query } = venueManagementQuerySchema
        .extend({
          kind: venueKindSchema.default("RENTAL"),
          query: z.string().trim().max(160).optional(),
        })
        .parse(request.query);
      response.json(await service.listPlaces(getAuth(request).userId, kind, after, query));
    }),
  );
  router.get(
    "/places/:placeId/resources",
    venueHandler(async (request, response) => {
      const { kind, editingListingId } = venuePlaceResourcesQuerySchema.parse(request.query);
      response.json(
        await service.placeResources(
          getAuth(request).userId,
          String(request.params.placeId),
          kind,
          editingListingId,
        ),
      );
    }),
  );
  router.get(
    "/mine",
    venueHandler(async (request, response) => {
      const { after } = venueManagementQuerySchema.parse(request.query);
      response.json(await service.mine(getAuth(request).userId, after));
    }),
  );
  router.get(
    "/hosting",
    venueHandler(async (request, response) => {
      const { after } = venueManagementQuerySchema.parse(request.query);
      response.json(await service.hostRequests(getAuth(request).userId, after));
    }),
  );
  router.get(
    "/hosting/:listingId",
    venueHandler(async (request, response) =>
      response.json({
        request: await service.hostRequest(
          getAuth(request).userId,
          String(request.params.listingId),
        ),
      }),
    ),
  );
  router.patch(
    "/hosting/:listingId",
    venueHandler(async (request, response) =>
      response.json({
        request: await service.decideHostRequest(
          getAuth(request).userId,
          String(request.params.listingId),
          venueHostDecisionSchema.parse(request.body),
        ),
      }),
    ),
  );
  router.get(
    "/open-matches/mine",
    venueHandler(async (request, response) =>
      response.json(await service.joinedOpenMatches(getAuth(request).userId)),
    ),
  );
  router.get(
    "/open-matches/group",
    venueHandler(async (request, response) =>
      response.json(
        await service.communityOpenMatches(
          getAuth(request).userId,
          venueOpenMatchGroupQuerySchema.parse(request.query),
        ),
      ),
    ),
  );
  router.get(
    "/open-matches/:bookingId",
    venueHandler(async (request, response) =>
      response.json(
        await service.openMatch(getAuth(request).userId, String(request.params.bookingId)),
      ),
    ),
  );
  router.post(
    "/open-matches/:bookingId/join",
    venueHandler(async (request, response) =>
      response.json(
        await service.joinOpenMatch(
          getAuth(request).userId,
          String(request.params.bookingId),
          venueOpenMatchJoinSchema.parse(request.body),
        ),
      ),
    ),
  );
  router.post(
    "/open-matches/:bookingId/leave",
    venueHandler(async (request, response) =>
      response.json(
        await service.leaveOpenMatch(getAuth(request).userId, String(request.params.bookingId)),
      ),
    ),
  );
  router.patch(
    "/bookings/:bookingId/open-match",
    venueHandler(async (request, response) =>
      response.json(
        await service.updateOpenMatch(
          getAuth(request).userId,
          String(request.params.bookingId),
          venueOpenMatchUpdateSchema.parse(request.body),
        ),
      ),
    ),
  );
  router.get(
    "/bookings/:bookingId/open-match/participants",
    venueHandler(async (request, response) =>
      response.json(
        await service.openMatchParticipantAnswers(
          getAuth(request).userId,
          String(request.params.bookingId),
        ),
      ),
    ),
  );
  router.get(
    "/bookings/:bookingId/open-match/shares",
    venueHandler(async (request, response) =>
      response.json(
        await service.openMatchShares(getAuth(request).userId, String(request.params.bookingId)),
      ),
    ),
  );
  router.post(
    "/bookings/:bookingId/open-match/shares",
    venueHandler(async (request, response) =>
      response.json(
        await service.shareOpenMatch(
          getAuth(request).userId,
          String(request.params.bookingId),
          venueOpenMatchShareSchema.parse(request.body),
        ),
      ),
    ),
  );
  router.post(
    "/bookings/:bookingId/open-match/invites",
    venueHandler(async (request, response) => {
      const { username } = venueOpenMatchInviteSchema.parse(request.body);
      response.json(
        await service.inviteToOpenMatch(
          getAuth(request).userId,
          String(request.params.bookingId),
          username,
        ),
      );
    }),
  );
  router.get(
    "/bookings",
    venueHandler(async (request, response) =>
      response.json(
        await service.bookings(
          getAuth(request).userId,
          venueBookingQuerySchema.parse(request.query),
        ),
      ),
    ),
  );
  router.get(
    "/bookings/:bookingId/credit-availability",
    venueHandler(async (request, response) => {
      const { date } = venueCreditDateSchema.parse(request.query);
      response.json(
        await service.classCreditAvailability(
          getAuth(request).userId,
          String(request.params.bookingId),
          date,
        ),
      );
    }),
  );
  router.post(
    "/bookings/:bookingId/credit-reservations",
    venueHandler(async (request, response) => {
      const result = await service.reserveClassCredit(
        getAuth(request).userId,
        String(request.params.bookingId),
        venueCreditReserveSchema.parse(request.body),
      );
      response.status(result.created ? 201 : 200).json({ booking: result.booking });
    }),
  );
  router.post(
    "/bookings/:bookingId/gym-visits",
    venueHandler(async (request, response) => {
      const booking = await service.recordGymVisit(
        getAuth(request).userId,
        String(request.params.bookingId),
        venueGymVisitSchema.parse(request.body),
      );
      response.json({ booking });
    }),
  );
  router.get(
    "/bookings/:bookingId",
    venueHandler(async (request, response) =>
      response.json(
        await service.booking(getAuth(request).userId, String(request.params.bookingId)),
      ),
    ),
  );
  router.get(
    "/bookings/:bookingId/extension-preview",
    venueHandler(async (request, response) => {
      response.json(
        await service.previewBookingExtension(
          getAuth(request).userId,
          String(request.params.bookingId),
          venueExtensionPreviewSchema.parse(request.query),
        ),
      );
    }),
  );
  router.post(
    "/bookings/:bookingId/requests",
    venueHandler(async (request, response) => {
      const booking = await service.requestBookingChange(
        getAuth(request).userId,
        String(request.params.bookingId),
        venueBookingRequestInputSchema.parse(request.body),
      );
      response.status(201).json({ booking });
    }),
  );
  router.patch(
    "/bookings/:bookingId/requests/:requestId",
    venueHandler(async (request, response) => {
      const booking = await service.decideBookingChange(
        getAuth(request).userId,
        String(request.params.bookingId),
        String(request.params.requestId),
        venueBookingRequestUpdateSchema.parse(request.body),
      );
      response.json({ booking });
    }),
  );
  router.patch(
    "/bookings/:bookingId",
    venueHandler(async (request, response) => {
      const booking = await service.updateBooking(
        getAuth(request).userId,
        String(request.params.bookingId),
        venueBookingUpdateSchema.parse(request.body),
      );
      response.json({ booking });
    }),
  );
  router.post(
    "/",
    venueHandler(async (request, response) => {
      const listing = await service.create(
        getAuth(request).userId,
        venueListingCreateSchema.parse(request.body),
      );
      response.status(201).json({ listing });
    }),
  );
  router.get(
    "/:listingId",
    venueHandler(async (request, response) =>
      response.json({
        listing: await service.detail(String(request.params.listingId), getAuth(request).userId),
      }),
    ),
  );
  router.patch(
    "/:listingId",
    venueHandler(async (request, response) => {
      const listing = await service.update(
        getAuth(request).userId,
        String(request.params.listingId),
        venueListingUpdateSchema.parse(request.body),
      );
      response.json({ listing });
    }),
  );
  router.post(
    "/:listingId/bookings",
    venueHandler(async (request, response) => {
      const result = await service.book(
        getAuth(request).userId,
        String(request.params.listingId),
        venueBookingInputSchema.parse(request.body),
      );
      response.status(result.created ? 201 : 200).json({ booking: result.booking });
    }),
  );
  return router;
}
