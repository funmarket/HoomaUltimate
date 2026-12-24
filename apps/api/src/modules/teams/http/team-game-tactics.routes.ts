import { Router } from "express";
import { z } from "zod";
import { footballFormatSchema } from "@hooma/contracts";
import { teamGameFormationSchema, teamGameSideSchema } from "@hooma/contracts/team-games";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { TeamGameTacticsService } from "../application/team-game-tactics.service.js";

/** Game-scoped tactics. Mounted before the generic `/teams/games/:gameId` read so paths do not clash. */
export function createTeamGameTacticsRouter(service: TeamGameTacticsService): Router {
  const router = Router();
  router.get(
    "/games/:gameId/tactics",
    asyncHandler(async (req, res) =>
      res.json(await service.matchTactics(getAuth(req).userId, String(req.params.gameId))),
    ),
  );
  router.put(
    "/games/:gameId/format",
    asyncHandler(async (req, res) => {
      const { format } = z.object({ format: footballFormatSchema }).strict().parse(req.body);
      res.json(await service.changeFormat(getAuth(req).userId, String(req.params.gameId), format));
    }),
  );
  router.put(
    "/games/:gameId/sides/:side/formation",
    asyncHandler(async (req, res) => {
      const side = z.object({ side: teamGameSideSchema }).parse(req.params).side;
      res.json(
        await service.saveSideFormation(
          getAuth(req).userId,
          String(req.params.gameId),
          side,
          teamGameFormationSchema.parse(req.body),
        ),
      );
    }),
  );
  return router;
}
