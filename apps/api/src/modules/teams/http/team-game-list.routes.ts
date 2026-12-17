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
  router.get(
    "/games/discover",
    asyncHandler(async (req, res) => {
      getAuth(req);
      res.set("Cache-Control", "private, no-store");
      res.json(await service.discover(req.query.cursor));
    }),
  );
  router.get(
    "/games/discover/:gameId",
    asyncHandler(async (req, res) => {
      getAuth(req);
      res.set("Cache-Control", "private, no-store");
      res.json(await service.spectatorGame(String(req.params.gameId)));
    }),
  );
  return router;
}
