import { Router } from "express";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RideRequestResponseService } from "../application/ride-request-response.service.js";

export function createRideRequestResponseRouter(service: RideRequestResponseService): Router {
  const router = Router();

  router.post(
    "/requests/:requestId/responses",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(await service.respond(getAuth(request).userId, String(request.params.requestId)));
    }),
  );

  router.get(
    "/requests/:requestId/responses/me",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.getMyResponseState(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  router.get(
    "/requests/:requestId/responses",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.listForRequester(
          getAuth(request).userId,
          String(request.params.requestId),
          request.query,
        ),
      );
    }),
  );

  router.post(
    "/requests/:requestId/responses/:responseId/accept",
    asyncHandler(async (request, response) => {
      response.json(
        await service.accept(
          getAuth(request).userId,
          String(request.params.requestId),
          String(request.params.responseId),
        ),
      );
    }),
  );

  router.post(
    "/requests/:requestId/responses/:responseId/reject",
    asyncHandler(async (request, response) => {
      response.json(
        await service.reject(
          getAuth(request).userId,
          String(request.params.requestId),
          String(request.params.responseId),
        ),
      );
    }),
  );

  router.put(
    "/requests/:requestId/responses/:responseId/meeting-point-share",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.shareMeetingPoint(
          getAuth(request).userId,
          String(request.params.requestId),
          String(request.params.responseId),
        ),
      );
    }),
  );

  router.delete(
    "/requests/:requestId/responses/:responseId/meeting-point-share",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.revokeMeetingPoint(
          getAuth(request).userId,
          String(request.params.requestId),
          String(request.params.responseId),
        ),
      );
    }),
  );

  router.post(
    "/requests/:requestId/responses/:responseId/pickup",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.confirmPickup(
          getAuth(request).userId,
          String(request.params.requestId),
          String(request.params.responseId),
        ),
      );
    }),
  );

  router.delete(
    "/requests/:requestId/responses/:responseId/pickup",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.clearPickupConfirmation(
          getAuth(request).userId,
          String(request.params.requestId),
          String(request.params.responseId),
        ),
      );
    }),
  );

  router.get(
    "/mine/responses",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(await service.listMine(getAuth(request).userId, request.query));
    }),
  );

  return router;
}
