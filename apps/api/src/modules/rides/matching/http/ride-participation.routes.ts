import { Router } from "express";
import { rideParticipationRequestSchema } from "@hooma/contracts/rides";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RideParticipationService } from "../application/ride-participation.service.js";

/** Seats: asking for one on an Offer, and the driver's decision on it. */
export interface RideParticipationMemberRouterServices {
  readonly participations: RideParticipationService;
}

export function createRideParticipationMemberRouter({
  participations,
}: RideParticipationMemberRouterServices): Router {
  const router = Router();

  router.post(
    "/offers/:offerId/participations",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await participations.requestParticipation(
            getAuth(request).userId,
            String(request.params.offerId),
            rideParticipationRequestSchema.parse(request.body),
          ),
        );
    }),
  );

  router.get(
    "/offers/:offerId/participations/me",
    asyncHandler(async (request, response) => {
      response.json(
        await participations.getMyParticipation(
          getAuth(request).userId,
          String(request.params.offerId),
        ),
      );
    }),
  );

  router.post(
    "/offers/:offerId/participations/:participationId/accept",
    asyncHandler(async (request, response) => {
      response.json(
        await participations.acceptParticipation(
          getAuth(request).userId,
          String(request.params.offerId),
          String(request.params.participationId),
        ),
      );
    }),
  );

  router.post(
    "/offers/:offerId/participations/:participationId/reject",
    asyncHandler(async (request, response) => {
      response.json(
        await participations.rejectParticipation(
          getAuth(request).userId,
          String(request.params.offerId),
          String(request.params.participationId),
        ),
      );
    }),
  );

  router.post(
    "/offers/:offerId/participations/:participationId/cancel",
    asyncHandler(async (request, response) => {
      response.json(
        await participations.cancelParticipation(
          getAuth(request).userId,
          String(request.params.offerId),
          String(request.params.participationId),
        ),
      );
    }),
  );

  router.post(
    "/offers/:offerId/participations/:participationId/complete",
    asyncHandler(async (request, response) => {
      response.json(
        await participations.completeJourney(
          getAuth(request).userId,
          String(request.params.offerId),
          String(request.params.participationId),
        ),
      );
    }),
  );

  router.post(
    "/offers/:offerId/participations/:participationId/pickup",
    asyncHandler(async (request, response) => {
      response.json(
        await participations.confirmPickup(
          getAuth(request).userId,
          String(request.params.offerId),
          String(request.params.participationId),
        ),
      );
    }),
  );

  router.delete(
    "/offers/:offerId/participations/:participationId/pickup",
    asyncHandler(async (request, response) => {
      response.json(
        await participations.clearPickupConfirmation(
          getAuth(request).userId,
          String(request.params.offerId),
          String(request.params.participationId),
        ),
      );
    }),
  );

  return router;
}
