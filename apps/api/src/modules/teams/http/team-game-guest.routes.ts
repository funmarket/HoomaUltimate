import { Router } from "express";
import { z } from "zod";
import { teamGameSideSchema } from "@hooma/contracts/team-games";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { AppError } from "../../../http/errors/app-error.js";
import { TeamGameError } from "../application/team-game.error.js";
import type { TeamGameGuestService } from "../application/team-game-guest.service.js";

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

export function createTeamGameGuestRouter(service: TeamGameGuestService): Router {
  const router = Router();
  router.post(
    "/games/:gameId/sides/:side/guest-invites",
    asyncHandler(async (req, res) => {
      const { side } = sideParams.parse(req.params);
      const { username } = z
        .object({ username: z.string().trim().min(1).max(64) })
        .strict()
        .parse(req.body);
      res.json(
        await mapTeamGameError(() =>
          service.invite(getAuth(req).userId, String(req.params.gameId), side, username),
        ),
      );
    }),
  );
  router.get(
    "/games/:gameId/sides/:side/guest-invites",
    asyncHandler(async (req, res) => {
      const { side } = sideParams.parse(req.params);
      res.json(
        await mapTeamGameError(() =>
          service.listForGame(getAuth(req).userId, String(req.params.gameId), side),
        ),
      );
    }),
  );
  router.delete(
    "/games/guest-invites/:inviteId",
    asyncHandler(async (req, res) => {
      res.json(
        await mapTeamGameError(() =>
          service.cancel(getAuth(req).userId, String(req.params.inviteId)),
        ),
      );
    }),
  );
  router.get(
    "/games/guest-invites/incoming",
    asyncHandler(async (req, res) => {
      res.json(await service.incoming(getAuth(req).userId));
    }),
  );
  for (const action of ["accept", "decline"] as const) {
    router.post(
      `/games/guest-invites/:inviteId/${action}`,
      asyncHandler(async (req, res) => {
        res.json(
          await mapTeamGameError(() =>
            service.respond(getAuth(req).userId, String(req.params.inviteId), action === "accept"),
          ),
        );
      }),
    );
  }
  return router;
}
