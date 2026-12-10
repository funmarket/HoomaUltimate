import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { AppError } from "../../../http/errors/app-error.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { TeamGameError } from "../application/team-game.error.js";
import type { TeamGameListService } from "../application/team-game-list.service.js";

export function createTeamGameListRouter(service: TeamGameListService): Router {
  const router = Router();
  router.get(
    "/:teamId/games",
    asyncHandler(async (req, res) => {
      try {
        res.json(await service.list(getAuth(req).userId, String(req.params.teamId)));
      } catch (error) {
        if (error instanceof TeamGameError)
          throw new AppError(error.statusCode, error.code, error.message);
        throw error;
      }
    }),
  );
  return router;
}
