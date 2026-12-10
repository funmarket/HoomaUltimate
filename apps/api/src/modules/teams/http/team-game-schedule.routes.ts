import { Router } from "express";
import { z } from "zod";
import { teamGameSideSchema } from "@hooma/contracts/team-games";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { AppError } from "../../../http/errors/app-error.js";
import { TeamGameError } from "../application/team-game.error.js";
import type { TeamGameScheduleService } from "../application/team-game-schedule.service.js";

const proposalBody = z
  .object({
    side: teamGameSideSchema,
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    placeId: z.string().min(1).nullable().optional(),
    venueName: z.string().trim().min(1).max(120).nullable().optional(),
    address: z.string().trim().min(1).max(240).nullable().optional(),
  })
  .strict();

async function mapTeamGameError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof TeamGameError)
      throw new AppError(error.statusCode, error.code, error.message);
    throw error;
  }
}

export function createTeamGameScheduleRouter(service: TeamGameScheduleService): Router {
  const router = Router();
  const gameId = (req: { params: Record<string, unknown> }) => String(req.params.gameId);
  const proposalId = (req: { params: Record<string, unknown> }) => String(req.params.proposalId);
  router.get(
    "/games/:gameId/schedule-proposals",
    asyncHandler(async (req, res) =>
      res.json(await mapTeamGameError(() => service.list(getAuth(req).userId, gameId(req)))),
    ),
  );
  router.post(
    "/games/:gameId/schedule-proposals",
    asyncHandler(async (req, res) => {
      const body = proposalBody.parse(req.body);
      res.status(201).json(
        await mapTeamGameError(() =>
          service.propose(getAuth(req).userId, gameId(req), body.side, {
            startsAt: body.startsAt,
            endsAt: body.endsAt,
            placeId: body.placeId ?? null,
            venueName: body.venueName ?? null,
            address: body.address ?? null,
          }),
        ),
      );
    }),
  );
  for (const action of ["accept", "decline", "withdraw"] as const) {
    router.post(
      `/games/:gameId/schedule-proposals/:proposalId/${action}`,
      asyncHandler(async (req, res) =>
        res.json(
          await mapTeamGameError(() =>
            service[action](getAuth(req).userId, gameId(req), proposalId(req)),
          ),
        ),
      ),
    );
  }
  return router;
}
