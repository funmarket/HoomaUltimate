import { Router } from "express";
import {
  rideCommunityBoardQuerySchema,
  rideCommunityKindSchema,
  rideRequestCreateSchema,
  rideRequestUpdateSchema,
} from "@hooma/contracts/rides";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import { rideListQuery } from "../../shared/http/ride-list-query.js";
import type { RideRequestService } from "../application/ride-request.service.js";

/** Requests: asking for a Ride, publicly or inside a community. */
export interface RideRequestPublicRouterServices {
  readonly requests: RideRequestService;
}

export function createRideRequestPublicRouter({
  requests,
}: RideRequestPublicRouterServices): Router {
  const router = Router();

  router.get(
    "/requests",
    asyncHandler(async (request, response) => {
      response.json(await requests.listPublicRequests(rideListQuery(request.query)));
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

export interface RideRequestMemberRouterServices {
  readonly requests: RideRequestService;
}

export function createRideRequestMemberRouter({
  requests,
}: RideRequestMemberRouterServices): Router {
  const router = Router();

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
        await requests.listCommunityRequests(userId, communityId, rideListQuery(request.query)),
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
    "/requests/:requestId/invitation",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await requests.getInvitedRequest(getAuth(request).userId, String(request.params.requestId)),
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
