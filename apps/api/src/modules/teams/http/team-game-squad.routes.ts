import { Router } from "express";
import { z } from "zod";
import { teamGameSideSchema } from "@hooma/contracts/team-games";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { AppError } from "../../../http/errors/app-error.js";
import { TeamGameError } from "../application/team-game.error.js";
import type { TeamGameSquadService } from "../application/team-game-squad.service.js";

const sideParams = z.object({ side: teamGameSideSchema });

async function mapTeamGameError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof TeamGameError)
      throw new AppError(error.statusCode, error.code, error.message);
    throw error;
  }
}

export function createTeamGameSquadRouter(service: TeamGameSquadService): Router {
  const router = Router();
  router.post(
    "/games/:gameId/sides/:side/participants",
    asyncHandler(async (req, res) => {
      const { side } = sideParams.parse(req.params);
      const { userId } = z
        .object({ userId: z.string().min(1) })
        .strict()
        .parse(req.body);
      res.json(
        await mapTeamGameError(() =>
          service.addPlayer(getAuth(req).userId, String(req.params.gameId), side, userId),
        ),
      );
    }),
  );
  router.delete(
    "/games/:gameId/sides/:side/participants/:userId",
    asyncHandler(async (req, res) => {
      const { side } = sideParams.parse(req.params);
      res.json(
        await mapTeamGameError(() =>
          service.removePlayer(
            getAuth(req).userId,
            String(req.params.gameId),
            side,
            String(req.params.userId),
          ),
        ),
      );
    }),
  );
  return router;
}
