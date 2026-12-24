import { acceptedLanguages } from "../../geolocation/http/accept-language.js";
import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import {
  rideCommunityBoardQuerySchema,
  rideCommunityTargetsSchema,
  rideCommunityKindSchema,
  rideMeetingPointInputSchema,
  rideLocationReverseInputSchema,
  rideLocationSearchInputSchema,
  rideContextSchema,
  rideMineQuerySchema,
  rideOfferCompleteSchema,
  rideOfferCreateSchema,
  rideOfferUpdateSchema,
  rideParticipationRequestSchema,
  rideRequestCreateSchema,
  rideRequestUpdateSchema,
} from "@hooma/contracts/rides";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { RideParticipationService } from "../application/ride-participation.service.js";
import type { RideOfferService } from "../application/ride-offer.service.js";
import type { RideRequestService } from "../application/ride-request.service.js";
import type { RideLocationService } from "../application/ride-location.service.js";
import type { RideMineService } from "../application/ride-mine.service.js";
import type { RideVehiclePhotoService } from "../application/ride-vehicle-photo.service.js";

function numberQuery(value: unknown, fallback: number): number {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stringQuery(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function dateQuery(value: unknown): Date | undefined {
  return typeof value === "string" && value.trim() ? new Date(value) : undefined;
}

interface RideListQueryInput {
  readonly limit: number;
  readonly cursor?: string;
  readonly context?: "MATCHDAY" | "GENERAL";
  readonly eventId?: string;
  readonly destinationPlaceId?: string;
  readonly from?: Date;
}

function listQuery(query: {
  readonly limit?: unknown;
  readonly cursor?: unknown;
  readonly context?: unknown;
  readonly eventId?: unknown;
  readonly destinationPlaceId?: unknown;
  readonly from?: unknown;
}): RideListQueryInput {
  const input: RideListQueryInput = { limit: numberQuery(query.limit, 20) };
  const cursor = stringQuery(query.cursor);
  const context = stringQuery(query.context);
  const eventId = stringQuery(query.eventId);
  const destinationPlaceId = stringQuery(query.destinationPlaceId);
  const from = dateQuery(query.from);

  return {
    ...input,
    ...(cursor !== undefined ? { cursor } : {}),
    ...(context !== undefined ? { context: rideContextSchema.parse(context) } : {}),
    ...(eventId !== undefined ? { eventId } : {}),
    ...(destinationPlaceId !== undefined ? { destinationPlaceId } : {}),
    ...(from !== undefined ? { from } : {}),
  };
}

export interface RidePublicRouterServices {
  readonly offers: RideOfferService;
  readonly requests: RideRequestService;
  readonly vehiclePhotos: RideVehiclePhotoService;
  readonly locations: RideLocationService;
}

export interface RideMemberRouterServices extends RidePublicRouterServices {
  readonly participations: RideParticipationService;
  readonly mine: RideMineService;
}

export function createRidePublicRouter({
  offers,
  requests,
  vehiclePhotos,
  locations,
}: RidePublicRouterServices): Router {
  const router = Router();

  router.get(
    "/offers",
    asyncHandler(async (request, response) => {
      response.json(await offers.listPublicOffers(listQuery(request.query)));
    }),
  );

  router.get(
    "/offers/:offerId/photo",
    asyncHandler(async (request, response) => {
      const photo = await vehiclePhotos.getPublicOfferVehiclePhoto(String(request.params.offerId));
      response
        .type(photo.contentType)
        .set("content-length", String(photo.sizeBytes))
        .send(Buffer.from(photo.body));
    }),
  );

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

  router.get(
    "/offers/:offerId",
    asyncHandler(async (request, response) => {
      response.json(await offers.getPublicOffer(String(request.params.offerId)));
    }),
  );

  router.get(
    "/requests",
    asyncHandler(async (request, response) => {
      response.json(await requests.listPublicRequests(listQuery(request.query)));
    }),
  );

  router.get(
    "/requests/:requestId",
    asyncHandler(async (request, response) => {
      response.json(await requests.getPublicRequest(String(request.params.requestId)));
    }),
  );

  return router;
}

export function createRideMemberRouter({
  offers,
  requests,
  vehiclePhotos,
  locations,
  participations,
  mine,
}: RideMemberRouterServices): Router {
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

  router.post(
    "/offers",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await offers.createOffer(
            getAuth(request).userId,
            rideOfferCreateSchema.parse(request.body),
          ),
        );
    }),
  );

  router.get(
    "/offers/:offerId/communities",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await offers.getOfferCommunityTargets(
          getAuth(request).userId,
          String(request.params.offerId),
        ),
      );
    }),
  );

  router.put(
    "/offers/:offerId/communities",
    asyncHandler(async (request, response) => {
      const targets = rideCommunityTargetsSchema.parse(request.body);
      response.json(
        await offers.setOfferCommunityTargets(
          getAuth(request).userId,
          String(request.params.offerId),
          targets,
        ),
      );
    }),
  );

  router.get(
    "/offers/:offerId/manage",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await offers.getMyOffer(getAuth(request).userId, String(request.params.offerId)),
      );
    }),
  );

  router.get(
    "/offers/:offerId/origin",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await offers.getPrivateOfferOrigin(
            getAuth(request).userId,
            String(request.params.offerId),
          ),
        );
    }),
  );

  router.get(
    "/offers/:offerId/history",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await offers.getAuthorizedOfferHistory(
            getAuth(request).userId,
            String(request.params.offerId),
          ),
        );
    }),
  );

  router.get(
    "/offers/:offerId/photo",
    asyncHandler(async (request, response) => {
      const photo = await vehiclePhotos.getAuthorizedOfferVehiclePhoto(
        getAuth(request).userId,
        String(request.params.offerId),
      );
      response
        .type(photo.contentType)
        .set("cache-control", "private, no-store")
        .set("content-length", String(photo.sizeBytes))
        .send(Buffer.from(photo.body));
    }),
  );

  router.patch(
    "/offers/:offerId",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.updateOffer(
          getAuth(request).userId,
          String(request.params.offerId),
          rideOfferUpdateSchema.parse(request.body),
        ),
      );
    }),
  );

  router.post(
    "/offers/:offerId/cancel",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.cancelOffer(getAuth(request).userId, String(request.params.offerId)),
      );
    }),
  );

  router.post(
    "/offers/:offerId/depart",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.departOffer(getAuth(request).userId, String(request.params.offerId)),
      );
    }),
  );

  router.post(
    "/offers/:offerId/complete",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.completeOffer(
          getAuth(request).userId,
          String(request.params.offerId),
          rideOfferCompleteSchema.parse(request.body ?? {}).early === true,
        ),
      );
    }),
  );

  router.put(
    "/offers/:offerId/photo",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const body = Buffer.isBuffer(request.body) ? new Uint8Array(request.body) : new Uint8Array();
      response.json(
        await vehiclePhotos.replaceOfferVehiclePhoto(
          getAuth(request).userId,
          String(request.params.offerId),
          {
            contentType: request.header("content-type") ?? "application/octet-stream",
            body,
          },
        ),
      );
    }),
  );

  router.delete(
    "/offers/:offerId/photo",
    asyncHandler(async (request, response) => {
      await vehiclePhotos.deleteOfferVehiclePhoto(
        getAuth(request).userId,
        String(request.params.offerId),
      );
      response.status(204).end();
    }),
  );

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
    "/offers/:offerId/stops",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(await offers.getOfferStops(getAuth(request).userId, String(request.params.offerId)));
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

  router.put(
    "/offers/:offerId/participations/:participationId/meeting-point",
    asyncHandler(async (request, response) => {
      response.json(
        await participations.upsertMeetingPoint(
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
        await participations.getMeetingPoint(
          getAuth(request).userId,
          String(request.params.participationId),
        ),
      );
    }),
  );

  router.get(
    "/participations/:participationId/meeting-point/map",
    asyncHandler(async (request, response) => {
      const preview = await participations.getMeetingPointMapPreview(
        getAuth(request).userId,
        String(request.params.participationId),
      );
      response
        .set("cache-control", "private, no-store")
        .type(preview.contentType)
        .send(Buffer.from(preview.body));
    }),
  );

  router.post(
    "/requests",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await requests.createRequest(
            getAuth(request).userId,
            rideRequestCreateSchema.parse(request.body),
          ),
        );
    }),
  );

  router.get(
    "/communities/:communityId/requests",
    asyncHandler(async (request, response) => {
      const { userId } = getAuth(request);
      const communityId = String(request.params.communityId);
      if (request.query.view !== undefined) {
        response.set("cache-control", "private, no-store");
        const { limit, kind } = rideCommunityBoardQuerySchema.parse(request.query);
        response.json(await requests.listCommunityBoardRequests(userId, communityId, limit, kind));
        return;
      }
      response.json(
        await requests.listCommunityRequests(userId, communityId, listQuery(request.query)),
      );
    }),
  );

  router.get(
    "/communities/:communityId/requests/:requestId",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await requests.getCommunityRequest(
          getAuth(request).userId,
          String(request.params.communityId),
          String(request.params.requestId),
          rideCommunityKindSchema.optional().parse(request.query.kind),
        ),
      );
    }),
  );

  router.get(
    "/requests/:requestId/manage",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await requests.getMyRequest(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  router.patch(
    "/requests/:requestId",
    asyncHandler(async (request, response) => {
      response.json(
        await requests.updateRequest(
          getAuth(request).userId,
          String(request.params.requestId),
          rideRequestUpdateSchema.parse(request.body),
        ),
      );
    }),
  );

  router.post(
    "/requests/:requestId/cancel",
    asyncHandler(async (request, response) => {
      response.json(
        await requests.cancelRequest(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  router.post(
    "/requests/:requestId/match",
    asyncHandler(async (request, response) => {
      response.json(
        await requests.matchRequest(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  router.post(
    "/requests/:requestId/complete",
    asyncHandler(async (request, response) => {
      response.json(
        await requests.completeRequest(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  return router;
}
