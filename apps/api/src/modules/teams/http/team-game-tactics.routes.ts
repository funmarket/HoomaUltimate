import { Router } from "express";
import { z } from "zod";
import { teamGameFormationSchema, teamGameSideSchema } from "@hooma/contracts/team-games";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { AppError } from "../../../http/errors/app-error.js";
import { TeamGameError } from "../application/team-game.error.js";
import type { TeamGameTacticsService } from "../application/team-game-tactics.service.js";

/** Game-scoped tactics. Mounted before the generic `/teams/games/:gameId` read so paths do not clash. */
async function mapTeamGameError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof TeamGameError)
      throw new AppError(error.statusCode, error.code, error.message);
    throw error;
  }
}

export function createTeamGameTacticsRouter(service: TeamGameTacticsService): Router {
  const router = Router();
  router.get(
    "/games/:gameId/tactics",
    asyncHandler(async (req, res) =>
      res.json(
        await mapTeamGameError(() =>
          service.matchTactics(getAuth(req).userId, String(req.params.gameId)),
        ),
      ),
    ),
  );
  router.put(
    "/games/:gameId/sides/:side/formation",
    asyncHandler(async (req, res) => {
      const side = z.object({ side: teamGameSideSchema }).parse(req.params).side;
      res.json(
        await mapTeamGameError(() =>
          service.saveSideFormation(
            getAuth(req).userId,
            String(req.params.gameId),
            side,
            teamGameFormationSchema.parse(req.body),
          ),
        ),
      );
    }),
  );
  return router;
}
