import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { EventShareService } from "../application/event-share.service.js";

export function createEventShareMemberRouter(service: EventShareService): Router {
  const router = Router();
  router.post(
    "/:eventId/shares",
    asyncHandler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      response
        .status(201)
        .json(await service.createShare(getAuth(request).userId, String(request.params.eventId)));
    }),
  );
  router.get(
    "/:eventId/shares",
    asyncHandler(async (request, response) => {
      response.json(
        await service.getShareStatus(getAuth(request).userId, String(request.params.eventId)),
      );
    }),
  );
  router.delete(
    "/:eventId/shares",
    asyncHandler(async (request, response) => {
      await service.revokeShare(getAuth(request).userId, String(request.params.eventId));
      response.status(204).end();
    }),
  );
  return router;
}

/** Guest-readable preview; unknown and revoked tokens are indistinguishable. */
export function createEventSharePublicRouter(service: EventShareService): Router {
  const router = Router();
  router.get(
    "/shares/:token",
    asyncHandler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      response.set("Referrer-Policy", "no-referrer");
      response.json(await service.getSharedGame(String(request.params.token)));
    }),
  );
  return router;
}
