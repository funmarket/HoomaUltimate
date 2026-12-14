import { Router } from "express";
import {
  teamGameOfficiatingSetupSchema,
  type TeamGameOfficiatingSetup,
  type TeamGameOfficiatingSetupState,
} from "@hooma/contracts/officiating";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
interface TeamGameOfficiating {
  state(actor: string, gameId: string): Promise<TeamGameOfficiatingSetupState>;
  apply(
    actor: string,
    gameId: string,
    input: TeamGameOfficiatingSetup,
  ): Promise<TeamGameOfficiatingSetupState>;
}

export function createTeamGameOfficiatingRouter(service: TeamGameOfficiating) {
  const router = Router();
  const path = "/games/:gameId/referee/setup";
  router.get(
    path,
    asyncHandler(async (req, res) => {
      res.json(await service.state(getAuth(req).userId, String(req.params.gameId)));
    }),
  );
  router.post(
    path,
    asyncHandler(async (req, res) => {
      res.json(
        await service.apply(
          getAuth(req).userId,
          String(req.params.gameId),
          teamGameOfficiatingSetupSchema.parse(req.body),
        ),
      );
    }),
  );
  return router;
}
