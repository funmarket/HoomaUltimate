import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { TeamGameLifecycleService } from "../application/team-game-lifecycle.service.js";

export function createTeamGameLifecycleRouter(service: TeamGameLifecycleService): Router {
  const router = Router();
  router.post(
    "/games/:gameId/cancel",
    asyncHandler(async (req, res) => {
      res.json(await service.cancel(getAuth(req).userId, String(req.params.gameId)));
    }),
  );
  return router;
}
