import { publicTeamFixturesQuerySchema } from "@hooma/contracts/team-games";
import { arenaStreamUpdateSchema } from "@hooma/contracts/arena-live";
import { Router } from "express";
import {
  tournamentCreateSchema,
  tournamentEntryCreateSchema,
  tournamentEntryDecisionSchema,
  tournamentInvitationDecisionSchema,
  tournamentListQuerySchema,
  tournamentMatchResultSchema,
  tournamentResultCorrectionSchema,
  tournamentMatchScheduleSchema,
  tournamentDrawPreviewSchema,
  tournamentStartSchema,
  tournamentLineupFreezeSchema,
} from "@hooma/contracts/tournaments";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { TournamentService } from "../application/tournament.service.js";

/** Signed-out browsing: competitions, brackets, confirmed results and team totals; no entry requests or controls. */
export function createTournamentPublicRouter(service: TournamentService): Router {
  const router = Router();
  const param = (value: unknown): string => String(value);
  router.get(
    "/",
    asyncHandler(async (req, res) =>
      res.json(await service.list(tournamentListQuerySchema.parse(req.query))),
    ),
  );
  router.get(
    "/fixture-feed",
    asyncHandler(async (req, res) => {
      const query = publicTeamFixturesQuerySchema.parse(req.query);
      res.json(await service.publicFixtures(query.cursor, query.live === "true", query));
    }),
  );
  router.get(
    "/:tournamentId",
    asyncHandler(async (req, res) =>
      res.json(await service.detail(null, param(req.params.tournamentId))),
    ),
  );
  router.get(
    "/:tournamentId/matches/:matchId/viewer-stats",
    asyncHandler(async (req, res) =>
      res.json(
        await service.viewerTeamStats(
          null,
          param(req.params.tournamentId),
          param(req.params.matchId),
        ),
      ),
    ),
  );
  router.get(
    "/:tournamentId/matches/:matchId/result/history",
    asyncHandler(async (req, res) =>
      res.json({
        items: await service.resultHistory(
          param(req.params.tournamentId),
          param(req.params.matchId),
        ),
      }),
    ),
  );
  return router;
}

export function createTournamentMemberRouter(service: TournamentService): Router {
  const router = Router();
  router.put(
    "/:tournamentId/matches/:matchId/broadcast",
    asyncHandler(async (req, res) => {
      await service.setMatchBroadcast(
        getAuth(req).userId,
        String(req.params.tournamentId),
        String(req.params.matchId),
        arenaStreamUpdateSchema.parse(req.body).link.trim(),
      );
      res.status(204).end();
    }),
  );
  const param = (value: unknown): string => String(value);

  router.get(
    "/",
    asyncHandler(async (req, res) =>
      res.json(await service.list(tournamentListQuerySchema.parse(req.query))),
    ),
  );
  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const tournament = await service.create(
        getAuth(req).userId,
        tournamentCreateSchema.parse(req.body),
      );
      res.status(201).json(tournament);
    }),
  );
  router.get(
    "/:tournamentId",
    asyncHandler(async (req, res) =>
      res.json(await service.detail(getAuth(req).userId, param(req.params.tournamentId))),
    ),
  );
  router.post(
    "/:tournamentId/entries",
    asyncHandler(async (req, res) => {
      const { teamId } = tournamentEntryCreateSchema.parse(req.body);
      res
        .status(201)
        .json(await service.register(getAuth(req).userId, param(req.params.tournamentId), teamId));
    }),
  );
  router.post(
    "/:tournamentId/invitations",
    asyncHandler(async (req, res) => {
      const { teamId } = tournamentEntryCreateSchema.parse(req.body);
      res
        .status(201)
        .json(await service.invite(getAuth(req).userId, param(req.params.tournamentId), teamId));
    }),
  );
  router.post(
    "/:tournamentId/entries/:entryId/invitation-response",
    asyncHandler(async (req, res) =>
      res.json(
        await service.respondToInvitation(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.entryId),
          tournamentInvitationDecisionSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.get(
    "/teams/:teamId/history",
    asyncHandler(async (req, res) =>
      res.json(await service.teamHistory(getAuth(req).userId, param(req.params.teamId))),
    ),
  );
  router.get(
    "/:tournamentId/matches/:matchId/team-facts",
    asyncHandler(async (req, res) =>
      res.json(
        await service.teamFacts(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.matchId),
        ),
      ),
    ),
  );
  router.get(
    "/:tournamentId/matches/:matchId/viewer-stats",
    asyncHandler(async (req, res) =>
      res.json(
        await service.viewerTeamStats(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.matchId),
        ),
      ),
    ),
  );
  router.get(
    "/:tournamentId/entries/:entryId/coaching",
    asyncHandler(async (req, res) =>
      res.json(
        await service.coachingBoard(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.entryId),
        ),
      ),
    ),
  );
  router.post(
    "/:tournamentId/entries/:entryId/decision",
    asyncHandler(async (req, res) =>
      res.json(
        await service.decide(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.entryId),
          tournamentEntryDecisionSchema.parse(req.body).decision,
        ),
      ),
    ),
  );
  router.post(
    "/:tournamentId/entries/:entryId/withdraw",
    asyncHandler(async (req, res) =>
      res.json(
        await service.withdraw(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.entryId),
        ),
      ),
    ),
  );
  router.post(
    "/:tournamentId/draw-preview",
    asyncHandler(async (req, res) =>
      res.json(
        await service.drawPreview(
          getAuth(req).userId,
          param(req.params.tournamentId),
          tournamentDrawPreviewSchema.parse(req.body ?? {}),
        ),
      ),
    ),
  );
  router.post(
    "/:tournamentId/start",
    asyncHandler(async (req, res) =>
      res.json(
        await service.start(
          getAuth(req).userId,
          param(req.params.tournamentId),
          tournamentStartSchema.parse(req.body ?? {}),
        ),
      ),
    ),
  );
  router.post(
    "/:tournamentId/cancel",
    asyncHandler(async (req, res) => {
      await service.cancel(getAuth(req).userId, param(req.params.tournamentId));
      res.status(204).end();
    }),
  );
  router.patch(
    "/:tournamentId/matches/:matchId",
    asyncHandler(async (req, res) =>
      res.json(
        await service.schedule(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.matchId),
          tournamentMatchScheduleSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.get(
    "/:tournamentId/matches/:matchId/lineup/:entryId",
    asyncHandler(async (req, res) =>
      res.json(
        await service.readFrozenLineup(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.matchId),
          param(req.params.entryId),
        ),
      ),
    ),
  );
  router.put(
    "/:tournamentId/matches/:matchId/lineup/:entryId",
    asyncHandler(async (req, res) => {
      await service.freezeLineup(
        getAuth(req).userId,
        param(req.params.tournamentId),
        param(req.params.matchId),
        param(req.params.entryId),
        tournamentLineupFreezeSchema.parse(req.body),
      );
      res.status(204).end();
    }),
  );
  router.post(
    "/:tournamentId/matches/:matchId/result",
    asyncHandler(async (req, res) =>
      res.json(
        await service.recordResult(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.matchId),
          tournamentMatchResultSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.post(
    "/:tournamentId/matches/:matchId/result/correction",
    asyncHandler(async (req, res) =>
      res.json(
        await service.correctResult(
          getAuth(req).userId,
          param(req.params.tournamentId),
          param(req.params.matchId),
          tournamentResultCorrectionSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.get(
    "/:tournamentId/matches/:matchId/result/history",
    asyncHandler(async (req, res) =>
      res.json({
        items: await service.resultHistory(
          param(req.params.tournamentId),
          param(req.params.matchId),
        ),
      }),
    ),
  );
  router.get(
    "/confirmed-facts/me",
    asyncHandler(async (req, res) => {
      const userId = getAuth(req).userId;
      res.json({ items: await service.confirmedFactsForUser(userId, userId) });
    }),
  );
  return router;
}
