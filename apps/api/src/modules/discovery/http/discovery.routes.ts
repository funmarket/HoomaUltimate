import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { DiscoveryService } from "../application/discovery.service.js";

export function createDiscoveryPublicRouter(service: DiscoveryService): Router {
  const router = Router();
  router.get(
    "/now",
    asyncHandler(async (req, res) => {
      const requestedLimit = Number(req.query.limit ?? 30);
      const limit = Number.isFinite(requestedLimit) ? requestedLimit : 30;
      const focusCommunityId = String(req.query.communityId ?? "").trim() || undefined;
      const order = req.query.order === "soonest" ? "soonest" : "default";
      res.json(
        await service.now(
          new Date(),
          limit,
          focusCommunityId,
          order,
          undefined,
          req.query.layout === "sections" && order === "soonest" ? "sections" : undefined,
        ),
      );
    }),
  );
  return router;
}

/** Mounted behind the existing member authentication boundary. */
export function createDiscoveryMemberRouter(service: DiscoveryService): Router {
  const router = Router();
  router.get(
    "/now",
    asyncHandler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      const limit = Number(request.query.limit ?? 30);
      response.json(
        await service.now(
          new Date(),
          Number.isFinite(limit) ? limit : 30,
          undefined,
          "soonest",
          getAuth(request).userId,
          request.query.layout === "sections" ? "sections" : undefined,
        ),
      );
    }),
  );
  return router;
}
