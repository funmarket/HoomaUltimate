import { Router } from "express";
import { arenaAthleteQuerySchema, arenaPublicChallengeQuerySchema } from "@hooma/contracts/arena";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { ArenaPublicService } from "../application/arena-public.service.js";

export function createArenaPublicRouter(service: ArenaPublicService): Router {
  const router = Router();
  router.use((_request, response, next) => {
    // Someone who hides must be gone from the next look, so nothing is kept in between.
    response.set("Cache-Control", "no-store");
    next();
  });
  router.get(
    "/athletes",
    asyncHandler(async (request, response) => {
      response.json(await service.listAthletes(arenaAthleteQuerySchema.parse(request.query)));
    }),
  );
  router.get(
    "/challenges",
    asyncHandler(async (request, response) => {
      response.json(
        await service.listChallenges(arenaPublicChallengeQuerySchema.parse(request.query)),
      );
    }),
  );
  return router;
}
