import { Router } from "express";
import { teamJoinRequestInputSchema } from "@hooma/contracts/team-join-requests";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { TeamJoinRequestService } from "../application/team-join-request.service.js";

export function createTeamJoinRequestRouter(service: TeamJoinRequestService): Router {
  const router = Router();
  router.post(
    "/:teamId/join-requests",
    asyncHandler(async (req, res) => {
      const { message } = teamJoinRequestInputSchema.parse(req.body ?? {});
      res.json(
        await service.request(getAuth(req).userId, String(req.params.teamId), message ?? null),
      );
    }),
  );
  router.get(
    "/:teamId/join-requests/own",
    asyncHandler(async (req, res) => {
      res.json(await service.own(getAuth(req).userId, String(req.params.teamId)));
    }),
  );
  router.get(
    "/:teamId/join-requests",
    asyncHandler(async (req, res) => {
      res.json(await service.listForTeam(getAuth(req).userId, String(req.params.teamId)));
    }),
  );
  router.delete(
    "/join-requests/:requestId",
    asyncHandler(async (req, res) => {
      res.json(await service.cancel(getAuth(req).userId, String(req.params.requestId)));
    }),
  );
  for (const action of ["accept", "decline"] as const) {
    router.post(
      `/join-requests/:requestId/${action}`,
      asyncHandler(async (req, res) => {
        res.json(
          await service.respond(
            getAuth(req).userId,
            String(req.params.requestId),
            action === "accept",
          ),
        );
      }),
    );
  }
  return router;
}
