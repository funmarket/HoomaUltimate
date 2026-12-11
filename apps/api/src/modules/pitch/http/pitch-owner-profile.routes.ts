import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchOwnerProfileService } from "../application/pitch-owner-profile.service.js";

const querySchema = z.object({ after: z.string().trim().min(1).max(100).optional() });

export function createPitchOwnerProfileMemberRouter(service: PitchOwnerProfileService): Router {
  const router = Router();
  router.get(
    "/owner-profile",
    asyncHandler(async (request, response) => {
      const { after } = querySchema.parse(request.query);
      response
        .set("cache-control", "private, no-store")
        .json(await service.mine(getAuth(request).userId, after));
    }),
  );
  return router;
}

export function createPitchOwnerProfilePublicRouter(service: PitchOwnerProfileService): Router {
  const router = Router();
  router.get(
    "/owner-profile/:username",
    asyncHandler(async (request, response) => {
      const { after } = querySchema.parse(request.query);
      const username = z.string().trim().min(1).max(100).parse(request.params.username);
      response.set("cache-control", "no-store").json(await service.publicProfile(username, after));
    }),
  );
  return router;
}
