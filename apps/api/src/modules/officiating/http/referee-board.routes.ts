import { Router } from "express";
import {
  officiatingActivationSchema,
  officiatingAddedTimeSchema,
  officiatingAppointmentSchema,
  officiatingDeviceAckSchema,
  officiatingDeviceCloseSchema,
  officiatingDeviceOverrideSchema,
  officiatingDevicePrepareSchema,
  officiatingDeviceReplaySchema,
  officiatingEventSchema,
  officiatingPeriodSchema,
  officiatingResponseSchema,
  officiatingRevokeSchema,
  officiatingStoppageSchema,
} from "@hooma/contracts/officiating";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { RefereeBoardService } from "../application/referee-board.service.js";

/** Signed-out spectators: the live score and clock of one public fixture. No command has a public twin. */
export function createRefereeBoardPublicRouter(
  service: RefereeBoardService,
  context: "TOURNAMENT" | "PLAY",
): Router {
  const router = Router();
  router.get(
    context === "PLAY" ? "/:eventId/referee" : "/:tournamentId/matches/:matchId/referee",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      const { eventId, tournamentId, matchId } = req.params;
      res.json(
        await service.state(null, String(eventId ?? tournamentId), String(eventId ?? matchId)),
      );
    }),
  );
  return router;
}

/** Mounted under /tournaments: the Referee Board for one existing fixture. */
export function createRefereeBoardRouter(
  service: RefereeBoardService,
  context: "TOURNAMENT" | "TEAM_GAME" | "PRIVATE" | "PLAY" = "TOURNAMENT",
): Router {
  const router = Router();
  const teamGame = context === "TEAM_GAME";
  const privateFixture = context === "PRIVATE";
  const play = context === "PLAY";
  const base = play
    ? "/:eventId/referee"
    : privateFixture
      ? "/private/:fixtureId/referee"
      : teamGame
        ? "/games/:gameId/referee"
        : "/:tournamentId/matches/:matchId/referee";
  if (privateFixture)
    router.use((_, res, next) => {
      res.setHeader("Cache-Control", "private, no-store");
      next();
    });
  const param = (value: unknown): string => String(value);
  const ids = (req: { params: Record<string, unknown> }) => ({
    tournamentId: param(
      play
        ? req.params.eventId
        : privateFixture
          ? req.params.fixtureId
          : teamGame
            ? req.params.gameId
            : req.params.tournamentId,
    ),
    tournamentMatchId: param(
      play
        ? req.params.eventId
        : privateFixture
          ? req.params.fixtureId
          : teamGame
            ? req.params.gameId
            : req.params.matchId,
    ),
  });

  router.get(
    "/referee/assignments",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
      res.json(await service.myAssignments(getAuth(req).userId, cursor));
    }),
  );

  if (privateFixture)
    router.get(
      `${base}/share`,
      asyncHandler(async (req, res) => {
        res.setHeader("Cache-Control", "private, no-store");
        res.json(
          await service.privateFixtureShare(getAuth(req).userId, param(req.params.fixtureId)),
        );
      }),
    );

  router.get(
    base,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(await service.state(getAuth(req).userId, tournamentId, tournamentMatchId));
    }),
  );

  router.post(
    `${base}/recording/prepare`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.prepareDeviceRecording(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingDevicePrepareSchema.parse(req.body),
        ),
      );
    }),
  );

  router.post(
    `${base}/recording/commands`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.replayDeviceCommand(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingDeviceReplaySchema.parse(req.body),
        ),
      );
    }),
  );

  router.post(
    `${base}/recording/ack`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.acknowledgeDeviceFlush(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingDeviceAckSchema.parse(req.body),
        ),
      );
    }),
  );

  router.post(
    `${base}/recording/close`,
    asyncHandler(async (req, res) => {
      const { tournamentId, tournamentMatchId } = ids(req);
      res.json(
        await service.closeDeviceRecording(
          getAuth(req).userId,
          tournamentId,
          tournamentMatchId,
          officiatingDeviceCloseSchema.parse(req.body),
        ),
      );
    }),
  );

  if (!privateFixture)
    router.post(
      `${base}/recording/override`,
      asyncHandler(async (req, res) => {
        const { tournamentId, tournamentMatchId } = ids(req);
        res.json(
          await service.overrideDeviceRecording(
            getAuth(req).userId,
            tournamentId,
            tournamentMatchId,
            officiatingDeviceOverrideSchema.parse(req.body),
          ),
        );
      }),
    );

  if (context === "TOURNAMENT" || play)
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

  if (context === "TOURNAMENT" || play)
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

  if (context === "TOURNAMENT" || play)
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

  if (!privateFixture)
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
