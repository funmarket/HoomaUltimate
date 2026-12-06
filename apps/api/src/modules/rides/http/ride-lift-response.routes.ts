import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { RideLiftResponseService } from "../application/ride-lift-response.service.js";

export function createRideLiftResponseRouter(service: RideLiftResponseService): Router {
  const router = Router();

  router.get(
    "/lift-responses/mine",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(await service.listMyReceipts(getAuth(request).userId));
    }),
  );

  router.get(
    "/requests/:requestId/lift-responses/mine/receipt",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.getMyReceipt(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  router.post(
    "/requests/:requestId/lift-responses",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response
        .status(201)
        .json(
          await service.createResponse(getAuth(request).userId, String(request.params.requestId)),
        );
    }),
  );

  router.get(
    "/requests/:requestId/lift-responses/mine",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.getMyResponse(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  router.post(
    "/requests/:requestId/lift-responses/mine/withdraw",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.withdrawMyResponse(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  router.get(
    "/requests/:requestId/lift-responses",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.listForOwner(getAuth(request).userId, String(request.params.requestId)),
      );
    }),
  );

  for (const action of ["accept", "decline"] as const) {
    router.post(
      `/requests/:requestId/lift-responses/:responseId/${action}`,
      asyncHandler(async (request, response) => {
        response.set("cache-control", "private, no-store");
        response.json(
          await service.decideForOwner(
            getAuth(request).userId,
            String(request.params.requestId),
            String(request.params.responseId),
            action === "accept" ? "ACCEPT" : "DECLINE",
          ),
        );
      }),
    );
  }

  return router;
}
