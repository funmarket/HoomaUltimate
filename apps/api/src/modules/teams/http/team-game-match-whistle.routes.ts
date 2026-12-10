import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { AppError } from "../../../http/errors/app-error.js";
import { TeamGameError } from "../application/team-game.error.js";
import type { TeamGameMatchWhistleService } from "../application/team-game-match-whistle.service.js";

// Length is enforced in the service so the limit and its message live with the Match Whistle policy.
const readQuery = z.object({ cursor: z.string().min(1).optional() });
const messageBody = z.object({ body: z.string() }).strict();

async function mapTeamGameError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof TeamGameError)
      throw new AppError(error.statusCode, error.code, error.message);
    throw error;
  }
}

export function createTeamGameMatchWhistleRouter(service: TeamGameMatchWhistleService): Router {
  const router = Router();
  router.use("/games/:gameId/match-whistle", (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/games/:gameId/match-whistle",
    asyncHandler(async (req, res) =>
      res.json(
        await mapTeamGameError(() =>
          service.read(
            getAuth(req).userId,
            String(req.params.gameId),
            readQuery.parse(req.query).cursor,
          ),
        ),
      ),
    ),
  );
  router.post(
    "/games/:gameId/match-whistle/messages",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await mapTeamGameError(() =>
            service.post(
              getAuth(req).userId,
              String(req.params.gameId),
              messageBody.parse(req.body).body,
            ),
          ),
        ),
    ),
  );
  return router;
}
