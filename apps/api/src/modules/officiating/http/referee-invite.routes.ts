import { Router } from "express";
import { refereeInviteTokenSchema } from "@hooma/contracts/officiating";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { RefereeInviteService } from "../application/referee-invite.service.js";

/** Mounted under /events: the organizer's copy action. */
export function createRefereeInviteOrganizerRouter(service: RefereeInviteService): Router {
  const router = Router();
  router.get(
    "/:eventId/referee/invite",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      response.json(await service.status(getAuth(request).userId, String(request.params.eventId)));
    }),
  );
  router.post(
    "/:eventId/referee/invite/link",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      response.json(
        await service.issueLink(getAuth(request).userId, String(request.params.eventId)),
      );
    }),
  );
  return router;
}

/** Mounted under /referee-invites. The token travels in the body so it stays out of request logs. */
export function createRefereeInvitePublicRouter(service: RefereeInviteService): Router {
  const router = Router();
  router.post(
    "/preview",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      response.json(await service.preview(refereeInviteTokenSchema.parse(request.body).token));
    }),
  );
  return router;
}

export function createRefereeInviteClaimRouter(service: RefereeInviteService): Router {
  const router = Router();
  router.post(
    "/claim",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      const { token } = refereeInviteTokenSchema.parse(request.body);
      response.json(await service.claim(getAuth(request).userId, token));
    }),
  );
  return router;
}
