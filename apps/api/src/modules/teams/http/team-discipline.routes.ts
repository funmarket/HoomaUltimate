import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { AppError } from "../../../http/errors/app-error.js";
import { TeamDisciplineError } from "../application/team-discipline.error.js";
import type { TeamDisciplineService } from "../application/team-discipline.service.js";

const reason = z.string().trim().min(1).max(300);
const yellowBody = z.object({ reason, gameId: z.string().min(1).nullable().optional() }).strict();
const voidBody = z.object({ reason }).strict();

async function mapTeamDisciplineError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof TeamDisciplineError)
      throw new AppError(error.statusCode, error.code, error.message);
    throw error;
  }
}

export function createTeamDisciplineRouter(service: TeamDisciplineService): Router {
  const router = Router();
  router.get(
    "/:teamId/discipline",
    asyncHandler(async (req, res) =>
      res.json(
        await mapTeamDisciplineError(() =>
          service.history(getAuth(req).userId, String(req.params.teamId)),
        ),
      ),
    ),
  );
  router.post(
    "/:teamId/players/:userId/yellow-cards",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await mapTeamDisciplineError(() =>
            service.issueYellow(
              getAuth(req).userId,
              String(req.params.teamId),
              String(req.params.userId),
              yellowBody.parse(req.body),
            ),
          ),
        ),
    ),
  );
  router.post(
    "/:teamId/discipline/:cardId/void",
    asyncHandler(async (req, res) =>
      res.json(
        await mapTeamDisciplineError(() =>
          service.voidCard(
            getAuth(req).userId,
            String(req.params.teamId),
            String(req.params.cardId),
            voidBody.parse(req.body).reason,
          ),
        ),
      ),
    ),
  );
  return router;
}
