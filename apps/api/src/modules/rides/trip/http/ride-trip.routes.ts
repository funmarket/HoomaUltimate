import { Buffer } from "node:buffer";
import { Router } from "express";
import {
  rideLocationReverseInputSchema,
  rideLocationSearchInputSchema,
  rideMeetingPointInputSchema,
  rideMineQuerySchema,
} from "@hooma/contracts/rides";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { acceptedLanguages } from "../../../geolocation/http/accept-language.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RideLocationService } from "../application/ride-location.service.js";
import type { RideMeetingPointService } from "../application/ride-meeting-point.service.js";
import type { RideMineService } from "../application/ride-mine.service.js";

/** The trip itself: My Rides, addresses, maps and the private meeting point. */
export interface RideTripPublicRouterServices {
  readonly locations: RideLocationService;
}

export function createRideTripPublicRouter({ locations }: RideTripPublicRouterServices): Router {
  const router = Router();

  router.get(
    "/offers/:offerId/map-location",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "public, max-age=0, must-revalidate")
        .json(await locations.getPublicOfferMapLocation(String(request.params.offerId)));
    }),
  );

  router.get(
    "/offers/:offerId/map",
    asyncHandler(async (request, response) => {
      const preview = await locations.getPublicOfferMapPreview(String(request.params.offerId));
      response
        .set("cache-control", "public, max-age=0, must-revalidate")
        .type(preview.contentType)
        .send(Buffer.from(preview.body));
    }),
  );

  return router;
}

export interface RideTripMemberRouterServices {
  readonly locations: RideLocationService;
  readonly meetingPoints: RideMeetingPointService;
  readonly mine: RideMineService;
}

export function createRideTripMemberRouter({
  locations,
  meetingPoints,
  mine,
}: RideTripMemberRouterServices): Router {
  const router = Router();

  router.post(
    "/locations/search",
    asyncHandler(async (request, response) => {
      const { query } = rideLocationSearchInputSchema.parse(request.body);
      response
        .set("cache-control", "private, no-store")
        .json(
          await locations.searchRideLocations(
            query,
            acceptedLanguages(request.header("accept-language")),
          ),
        );
    }),
  );

  router.post(
    "/locations/reverse",
    asyncHandler(async (request, response) => {
      const { latitude, longitude } = rideLocationReverseInputSchema.parse(request.body);
      response
        .set("cache-control", "private, no-store")
        .json(
          await locations.reverseRideLocation(
            latitude,
            longitude,
            acceptedLanguages(request.header("accept-language")),
          ),
        );
    }),
  );

  router.get(
    "/mine",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await mine.getMyRides(getAuth(request).userId, rideMineQuerySchema.parse(request.query)),
      );
    }),
  );

  router.put(
    "/offers/:offerId/participations/:participationId/meeting-point",
    asyncHandler(async (request, response) => {
      response.json(
        await meetingPoints.upsertMeetingPoint(
          getAuth(request).userId,
          String(request.params.offerId),
          String(request.params.participationId),
          rideMeetingPointInputSchema.parse(request.body),
        ),
      );
    }),
  );

  router.get(
    "/participations/:participationId/meeting-point",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await meetingPoints.getMeetingPoint(
          getAuth(request).userId,
          String(request.params.participationId),
        ),
      );
    }),
  );

  router.get(
    "/participations/:participationId/meeting-point/map",
    asyncHandler(async (request, response) => {
      const preview = await meetingPoints.getMeetingPointMapPreview(
        getAuth(request).userId,
        String(request.params.participationId),
      );
      response
        .set("cache-control", "private, no-store")
        .type(preview.contentType)
        .send(Buffer.from(preview.body));
    }),
  );

  return router;
}
