import { Router } from "express";
import {
  officiatingActivationSchema,
  officiatingAddedTimeSchema,
  officiatingAppointmentSchema,
  officiatingEventSchema,
  officiatingPeriodSchema,
  officiatingResponseSchema,
  officiatingReportConfirmSchema,
  officiatingReportReturnSchema,
  officiatingReportSubmitSchema,
  officiatingRevokeSchema,
  officiatingStoppageSchema,
} from "@hooma/contracts/officiating";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { RefereeBoardService } from "../application/referee-board.service.js";

/** Mounted under /tournaments: the Referee Board for one existing fixture. */
export function createRefereeBoardRouter(
  service: RefereeBoardService,
  context: "TOURNAMENT" | "TEAM_GAME" = "TOURNAMENT",
): Router {
  const router = Router();
  const teamGame = context === "TEAM_GAME";
  const base = teamGame ? "/games/:gameId/referee" : "/:tournamentId/matches/:matchId/referee";
  const param = (value: unknown): string => String(value);
  const ids = (req: { params: Record<string, unknown> }) => ({
    tournamentId: param(teamGame ? req.params.gameId : req.params.tournamentId),
    tournamentMatchId: param(teamGame ? req.params.gameId : req.params.matchId),
  });

  router.get(
    base,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(await service.state(getAuth(req).userId, tournamentId, tournamentMatchId));
    }),
  );

  if (!teamGame)
    router.put(
      `${base}/activation`,
      asyncHandler(async (req, res) => {
        const { tournamentId, tournamentMatchId } = ids(req);
        res.json(
          await service.setActivation(
            getAuth(req).userId,
            tournamentId,
            tournamentMatchId,
            officiatingActivationSchema.parse(req.body),
          ),
        );
      }),
    );

  if (!teamGame)
    router.post(
      `${base}/appointment`,
      asyncHandler(async (req, res) => {
        const { tournamentId, tournamentMatchId } = ids(req);
        res.json(
          await service.appoint(
            getAuth(req).userId,
            tournamentId,
            tournamentMatchId,
            officiatingAppointmentSchema.parse(req.body),
          ),
        );
      }),
    );

  router.post(
    `${base}/report`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.submitReport(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingReportSubmitSchema.parse(req.body),
        ),
      );
    }),
  );
  router.post(
    `${base}/report/return`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.returnReport(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingReportReturnSchema.parse(req.body),
        ),
      );
    }),
  );
  router.post(
    `${base}/report/confirm`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.confirmReport(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingReportConfirmSchema.parse(req.body),
        ),
      );
    }),
  );

  if (!teamGame)
    router.post(
      `${base}/appointment/revoke`,
      asyncHandler(async (req, res) => {
        const { tournamentId, tournamentMatchId } = ids(req);
        res.json(
          await service.revoke(
            getAuth(req).userId,
            tournamentId,
            tournamentMatchId,
            officiatingRevokeSchema.parse(req.body),
          ),
        );
      }),
    );

  router.post(
    `${base}/appointment/response`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.respond(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingResponseSchema.parse(req.body),
        ),
      );
    }),
  );

  router.post(
    `${base}/period`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.period(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingPeriodSchema.parse(req.body),
        ),
      );
    }),
  );

  router.post(
    `${base}/stoppage`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.stoppage(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingStoppageSchema.parse(req.body),
        ),
      );
    }),
  );

  router.post(
    `${base}/added-time`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.addedTime(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingAddedTimeSchema.parse(req.body),
        ),
      );
    }),
  );

  router.post(
    `${base}/events`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.recordEvent(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingEventSchema.parse(req.body),
        ),
      );
    }),
  );

  return router;
}
