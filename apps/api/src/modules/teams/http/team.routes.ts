import { fixtureFiltersSchema, publicTeamFixturesQuerySchema } from "@hooma/contracts/team-games";
import { arenaStreamUpdateSchema } from "@hooma/contracts/arena-live";
import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import { z } from "zod";
import {
  footballFormatSchema,
  teamAssistantSchema,
  teamChallengeCreateSchema,
  teamChallengeMessageSchema,
  teamCreateSchema,
  teamLineupSchema,
  teamPlayerSchema,
  teamUpdateSchema,
} from "@hooma/contracts";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { createTeamSeasonStatistics } from "../application/team-season-statistics.js";
import type { TeamService } from "../application/team.service.js";
import type { TeamIdentityMediaService } from "../application/team-identity-media.service.js";

const identitySlotSchema = z.enum(["badge", "banner"]);

function numberQuery(value: unknown, fallback: number): number {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function createTeamPublicRouter(
  service: TeamService,
  media: TeamIdentityMediaService,
  seasonStatistics: ReturnType<typeof createTeamSeasonStatistics>["forTeam"],
): Router {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
      const search = typeof req.query.search === "string" ? req.query.search : undefined;
      const city = typeof req.query.city === "string" ? req.query.city : undefined;
      const houma = typeof req.query.houma === "string" ? req.query.houma : undefined;
      res.json(
        await service.listPublic({
          limit: numberQuery(req.query.limit, 30),
          ...(cursor !== undefined ? { cursor } : {}),
          ...(search !== undefined ? { search } : {}),
          ...(city !== undefined ? { city } : {}),
          ...(houma !== undefined ? { houma } : {}),
        }),
      );
    }),
  );
  router.get(
    "/challenge-feed",
    asyncHandler(async (req, res) => {
      const query = publicTeamFixturesQuerySchema.parse(req.query);
      res.json(await service.publicFixtures(query.cursor, query.live === "true", query));
    }),
  );
  router.get(
    "/challenges/:id",
    asyncHandler(async (req, res) =>
      res.json(await service.publicFixture("challenge", String(req.params.id))),
    ),
  );
  router.get(
    "/games/:id/challenge-summary",
    asyncHandler(async (req, res) =>
      res.json(await service.publicFixture("game", String(req.params.id))),
    ),
  );
  router.get(
    "/:id/identity/:slot/content",
    asyncHandler(async (req, res) => {
      const slot = identitySlotSchema.parse(String(req.params.slot));
      const snapshotVersion = z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional()
        .parse(req.query.snapshot);
      const content = await media.contentPublic(String(req.params.id), slot, snapshotVersion);
      res.setHeader("cache-control", "private, no-store");
      res.setHeader("cross-origin-resource-policy", "cross-origin");
      res.setHeader("x-content-type-options", "nosniff");
      res.type("image/webp").send(Buffer.from(content.body));
    }),
  );
  router.get(
    "/:id/season-statistics",
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      await service.getPublic(id);
      const { season = new Date().getUTCFullYear(), format } = fixtureFiltersSchema.parse(
        req.query,
      );
      res.json({ stats: await seasonStatistics(id, { season, format }) });
    }),
  );
  router.get(
    "/:id",
    asyncHandler(async (req, res) => res.json(await service.getPublic(String(req.params.id)))),
  );
  return router;
}

export function createTeamMemberRouter(
  service: TeamService,
  media: TeamIdentityMediaService,
): Router {
  const router = Router();
  router.get(
    "/games/:id/broadcast",
    asyncHandler(async (req, res) =>
      res.json(await service.gameBroadcast(getAuth(req).userId, String(req.params.id))),
    ),
  );
  router.put(
    "/games/:id/broadcast",
    asyncHandler(async (req, res) => {
      await service.setGameBroadcast(
        getAuth(req).userId,
        String(req.params.id),
        arenaStreamUpdateSchema.parse(req.body).link.trim(),
      );
      res.status(204).end();
    }),
  );
  router.post(
    "/:teamId/identity/:slot/upload",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (req, res) => {
      const slot = identitySlotSchema.parse(String(req.params.slot));
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      res.status(201).json(
        await media.upload(getAuth(req).userId, String(req.params.teamId), slot, {
          body,
          contentType: req.get("content-type") ?? "",
        }),
      );
    }),
  );
  router.get(
    "/mine",
    asyncHandler(async (req, res) => res.json(await service.myTeams(getAuth(req).userId))),
  );
  router.get(
    "/:teamId/identity/:slot/content",
    asyncHandler(async (req, res) => {
      const slot = identitySlotSchema.parse(String(req.params.slot));
      const content = await media.contentForMember(
        getAuth(req).userId,
        String(req.params.teamId),
        slot,
      );
      res.setHeader("cache-control", "private, no-store");
      res.setHeader("x-content-type-options", "nosniff");
      res.type("image/webp").send(Buffer.from(content.body));
    }),
  );
  router.get(
    "/:teamId/challenge-readiness",
    asyncHandler(async (req, res) => {
      const query = z
        .object({ opponentTeamId: z.string().min(1), format: footballFormatSchema })
        .parse(req.query);
      res.json(
        await service.challengeReadiness(
          getAuth(req).userId,
          String(req.params.teamId),
          query.opponentTeamId,
          query.format,
        ),
      );
    }),
  );
  router.get(
    "/:teamId/control",
    asyncHandler(async (req, res) =>
      res.json(await service.managedDetail(getAuth(req).userId, String(req.params.teamId))),
    ),
  );
  router.get(
    "/managed",
    asyncHandler(async (req, res) => res.json(await service.managedTeams(getAuth(req).userId))),
  );
  router.get(
    "/offers/recruiting-teams",
    asyncHandler(async (req, res) => res.json(await service.recruitingTeams(getAuth(req).userId))),
  );
  router.get(
    "/offers/incoming",
    asyncHandler(async (req, res) =>
      res.json(await service.incomingPlayerOffers(getAuth(req).userId)),
    ),
  );
  router.post(
    "/offers/:offerId/accept",
    asyncHandler(async (req, res) =>
      res.json(await service.acceptPlayerOffer(getAuth(req).userId, String(req.params.offerId))),
    ),
  );
  router.post(
    "/offers/:offerId/decline",
    asyncHandler(async (req, res) =>
      res.json(await service.declinePlayerOffer(getAuth(req).userId, String(req.params.offerId))),
    ),
  );
  router.get(
    "/challenges/incoming",
    asyncHandler(async (req, res) =>
      res.json(await service.incoming(getAuth(req).userId, numberQuery(req.query.limit, 30))),
    ),
  );
  router.get(
    "/challenges/outgoing",
    asyncHandler(async (req, res) =>
      res.json(await service.outgoing(getAuth(req).userId, numberQuery(req.query.limit, 30))),
    ),
  );
  router.get(
    "/challenges/:challengeId/messages",
    asyncHandler(async (req, res) =>
      res.json(await service.messages(getAuth(req).userId, String(req.params.challengeId))),
    ),
  );
  router.post(
    "/challenges/:challengeId/messages",
    asyncHandler(async (req, res) => {
      const input = teamChallengeMessageSchema.parse(req.body);
      res
        .status(201)
        .json(
          await service.createMessage(
            getAuth(req).userId,
            String(req.params.challengeId),
            input.body,
          ),
        );
    }),
  );
  router.post(
    "/challenges/:challengeId/accept",
    asyncHandler(async (req, res) =>
      res.json(await service.accept(getAuth(req).userId, String(req.params.challengeId))),
    ),
  );
  router.post(
    "/challenges/:challengeId/decline",
    asyncHandler(async (req, res) =>
      res.json(await service.decline(getAuth(req).userId, String(req.params.challengeId))),
    ),
  );
  router.post(
    "/challenges/:challengeId/cancel",
    asyncHandler(async (req, res) =>
      res.json(await service.cancel(getAuth(req).userId, String(req.params.challengeId))),
    ),
  );
  router.get(
    "/challenges/:challengeId",
    asyncHandler(async (req, res) =>
      res.json(await service.challenge(getAuth(req).userId, String(req.params.challengeId))),
    ),
  );
  router.post(
    "/challenges",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await service.createChallenge(
            getAuth(req).userId,
            teamChallengeCreateSchema.parse(req.body),
          ),
        ),
    ),
  );
  router.get(
    "/games/:gameId",
    asyncHandler(async (req, res) =>
      res.json(await service.game(getAuth(req).userId, String(req.params.gameId))),
    ),
  );
  router.get(
    "/games",
    asyncHandler(async (req, res) =>
      res.json(await service.games(getAuth(req).userId, numberQuery(req.query.limit, 30))),
    ),
  );
  router.post(
    "/:teamId/players",
    asyncHandler(async (req, res) => {
      const input = teamPlayerSchema.parse(req.body);
      res
        .status(201)
        .json(
          await service.addPlayer(getAuth(req).userId, String(req.params.teamId), input.userId),
        );
    }),
  );
  router.delete(
    "/:teamId/players/:userId",
    asyncHandler(async (req, res) =>
      res.json(
        await service.removePlayer(
          getAuth(req).userId,
          String(req.params.teamId),
          String(req.params.userId),
        ),
      ),
    ),
  );
  router.post(
    "/:teamId/assistants",
    asyncHandler(async (req, res) => {
      const input = teamAssistantSchema.parse(req.body);
      res
        .status(201)
        .json(
          await service.assignAssistant(
            getAuth(req).userId,
            String(req.params.teamId),
            input.userId,
            input.capabilities,
          ),
        );
    }),
  );
  router.delete(
    "/:teamId/assistants/:userId",
    asyncHandler(async (req, res) =>
      res.json(
        await service.revokeAssistant(
          getAuth(req).userId,
          String(req.params.teamId),
          String(req.params.userId),
        ),
      ),
    ),
  );
  router.get(
    "/:teamId/lineups/current",
    asyncHandler(async (req, res) =>
      res.json(await service.currentLineup(getAuth(req).userId, String(req.params.teamId))),
    ),
  );
  router.put(
    "/:teamId/lineups/current",
    asyncHandler(async (req, res) =>
      res.json(
        await service.saveCurrentLineup(
          getAuth(req).userId,
          String(req.params.teamId),
          teamLineupSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.patch(
    "/:teamId",
    asyncHandler(async (req, res) =>
      res.json(
        await service.update(
          getAuth(req).userId,
          String(req.params.teamId),
          teamUpdateSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.delete(
    "/:teamId",
    asyncHandler(async (req, res) =>
      res.json(await service.archive(getAuth(req).userId, String(req.params.teamId))),
    ),
  );
  router.post(
    "/",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(await service.create(getAuth(req).userId, teamCreateSchema.parse(req.body))),
    ),
  );
  return router;
}
