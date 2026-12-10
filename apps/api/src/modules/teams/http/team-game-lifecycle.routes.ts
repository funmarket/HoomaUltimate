import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { AppError } from "../../../http/errors/app-error.js";
import { TeamGameError } from "../application/team-game.error.js";
import type { TeamGameLifecycleService } from "../application/team-game-lifecycle.service.js";

export function createTeamGameLifecycleRouter(service: TeamGameLifecycleService): Router {
  const router = Router();
  router.post(
    "/games/:gameId/cancel",
    asyncHandler(async (req, res) => {
      try {
        res.json(await service.cancel(getAuth(req).userId, String(req.params.gameId)));
      } catch (error) {
        if (error instanceof TeamGameError)
          throw new AppError(error.statusCode, error.code, error.message);
        throw error;
      }
    }),
  );
  return router;
}
