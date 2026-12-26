import { Router } from "express";
import { arenaStreamUpdateSchema } from "@hooma/contracts/arena-live";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ArenaLiveService } from "../application/arena-live.service.js";

/** An athlete's own stream on their own challenge. */
export function createArenaLiveRouter(service: ArenaLiveService): Router {
  const router = Router();
  const path = "/challenges/:challengeId/stream";
  router.use(path, (_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    path,
    asyncHandler(async (request, response) => {
      response.json(
        await service.getOwn(getAuth(request).userId, String(request.params.challengeId)),
      );
    }),
  );
  router.put(
    path,
    asyncHandler(async (request, response) => {
      const { link } = arenaStreamUpdateSchema.parse(request.body);
      response.json(
        await service.setStream(getAuth(request).userId, String(request.params.challengeId), link),
      );
    }),
  );
  router.post(
    `${path}/live`,
    asyncHandler(async (request, response) => {
      response.json(
        await service.goLive(getAuth(request).userId, String(request.params.challengeId)),
      );
    }),
  );
  router.delete(
    path,
    asyncHandler(async (request, response) => {
      response.json(
        await service.removeStream(getAuth(request).userId, String(request.params.challengeId)),
      );
    }),
  );
  return router;
}

/** What anyone may watch. */
export function createArenaLivePublicRouter(service: ArenaLiveService): Router {
  const router = Router();
  router.get(
    "/challenges/:challengeId/live",
    asyncHandler(async (request, response) => {
      // Made private or taken down must be gone at the next look.
      response.set("Cache-Control", "no-store");
      response.json(await service.getPublic(String(request.params.challengeId)));
    }),
  );
  return router;
}
