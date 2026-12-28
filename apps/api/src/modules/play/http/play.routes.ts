import { Router } from "express";
import {
  openPlayFilterSchema,
  playEventInviteInputSchema,
  playPlayerAvailabilityInputSchema,
  playPlayerListingInputSchema,
  playTeamOfferInputSchema,
} from "@hooma/contracts/play";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PlayService } from "../application/play.service.js";

function numberQuery(value: unknown, fallback: number) {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function openMatchesHandler(service: PlayService) {
  return asyncHandler(async (request, response) => {
    const cursor = typeof request.query.cursor === "string" ? request.query.cursor : undefined;
    response.json(
      await service.openMatches(
        numberQuery(request.query.limit, 50),
        cursor,
        request.query.available === "1",
        openPlayFilterSchema.parse(request.query),
      ),
    );
  });
}

function openMatchCalendarHandler(service: PlayService) {
  return asyncHandler(async (request, response) => {
    response.json(await service.openMatchCalendar(request.query.available === "1"));
  });
}

/** Signed-out browsing: the member reads as seen by a visitor, who may open only public games. */
export function createPlayPublicRouter(service: PlayService): Router {
  const router = Router();
  router.get("/open-matches", openMatchesHandler(service));
  router.get("/open-matches/calendar", openMatchCalendarHandler(service));
  router.get(
    "/matches/:eventId",
    asyncHandler(async (request, response) => {
      response.json(await service.matchDetail(null, String(request.params.eventId)));
    }),
  );
  router.get(
    "/player-listings",
    asyncHandler(async (request, response) => {
      response.json(await service.listPublic(numberQuery(request.query.limit, 30)));
    }),
  );
  return router;
}

export function createPlayMemberRouter(service: PlayService): Router {
  const router = Router();
  router.get("/open-matches", openMatchesHandler(service));
  router.get("/open-matches/calendar", openMatchCalendarHandler(service));
  router.get(
    "/matches/:eventId",
    asyncHandler(async (request, response) => {
      response.json(
        await service.matchDetail(getAuth(request).userId, String(request.params.eventId)),
      );
    }),
  );
  router.get(
    "/player-listing",
    asyncHandler(async (request, response) => {
      response.json(await service.getMine(getAuth(request).userId));
    }),
  );
  router.patch(
    "/player-listing",
    asyncHandler(async (request, response) => {
      response.json(
        await service.setMyAvailability(
          getAuth(request).userId,
          playPlayerAvailabilityInputSchema.parse(request.body),
        ),
      );
    }),
  );
  // Adapter for older cached clients (exclusive value); retired with `lookingFor`.
  router.put(
    "/player-listing",
    asyncHandler(async (request, response) => {
      response.json(
        await service.saveMyLegacyChoice(
          getAuth(request).userId,
          playPlayerListingInputSchema.parse(request.body),
        ),
      );
    }),
  );
  router.delete(
    "/player-listing",
    asyncHandler(async (request, response) => {
      response.json(await service.removeMine(getAuth(request).userId));
    }),
  );
  router.get(
    "/player-actions",
    asyncHandler(async (request, response) => {
      response.json(await service.actionState(getAuth(request).userId));
    }),
  );
  router.get(
    "/managed-events",
    asyncHandler(async (request, response) => {
      const view = request.query.view;
      if (view === "mine") {
        response.setHeader("cache-control", "private, no-store");
        const cursor = typeof request.query.cursor === "string" ? request.query.cursor : null;
        const limit = Number(request.query.limit || 50);
        response.json(
          await service.minePlayEvents(
            getAuth(request).userId,
            cursor,
            Number.isFinite(limit) ? limit : 50,
          ),
        );
        return;
      }
      const history = view === "play-again";
      if (history) response.setHeader("cache-control", "private, no-store");
      response.json(await service.managedPlayEvents(getAuth(request).userId, history));
    }),
  );
  router.get(
    "/referee-candidates",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      response.json(await service.refereeCandidates(getAuth(request).userId));
    }),
  );
  router.post(
    "/player-listings/:listingId/team-offer",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await service.sendTeamOffer(
            getAuth(request).userId,
            String(request.params.listingId),
            playTeamOfferInputSchema.parse(request.body),
          ),
        );
    }),
  );
  router.post(
    "/player-listings/:listingId/event-invite",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await service.sendEventInvite(
            getAuth(request).userId,
            String(request.params.listingId),
            playEventInviteInputSchema.parse(request.body),
          ),
        );
    }),
  );
  return router;
}
