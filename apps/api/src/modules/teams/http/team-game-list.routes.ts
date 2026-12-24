import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { TeamGameListService } from "../application/team-game-list.service.js";

export function createTeamGameListRouter(service: TeamGameListService): Router {
  const router = Router();
  router.get(
    "/:teamId/games",
    asyncHandler(async (req, res) => {
      res.json(await service.list(getAuth(req).userId, String(req.params.teamId)));
    }),
  );
  return router;
}
