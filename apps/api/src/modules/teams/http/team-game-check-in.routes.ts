import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { AppError } from "../../../http/errors/app-error.js";
import { TeamGameError } from "../application/team-game.error.js";
import type { TeamGameCheckInService } from "../application/team-game-check-in.service.js";

const checkInBodySchema = z
  .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
  .nullable()
  .optional();

async function mapTeamGameError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof TeamGameError)
      throw new AppError(error.statusCode, error.code, error.message);
    throw error;
  }
}

export function createTeamGameCheckInRouter(service: TeamGameCheckInService): Router {
  const router = Router();
  router.get(
    "/games/:gameId/check-ins",
    asyncHandler(async (req, res) =>
      res.json(
        await mapTeamGameError(() =>
          service.attendance(getAuth(req).userId, String(req.params.gameId)),
        ),
      ),
    ),
  );
  router.post(
    "/games/:gameId/check-in",
    asyncHandler(async (req, res) =>
      res.json(
        await mapTeamGameError(() =>
          service.checkIn(
            getAuth(req).userId,
            String(req.params.gameId),
            checkInBodySchema.parse(req.body) ?? null,
          ),
        ),
      ),
    ),
  );
  return router;
}
