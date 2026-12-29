import type { createArenaPersonTable } from "../application/arena-person-table.js";
import { fixtureFiltersSchema } from "@hooma/contracts/team-games";
import type { createTeamSeasonStatistics } from "../../teams/application/team-season-statistics.js";
import { Router } from "express";
import {
  arenaAthleteQuerySchema,
  arenaPublicChallengeQuerySchema,
  arenaRankQuerySchema,
} from "@hooma/contracts/arena";
import {
  arenaPassportListQuerySchema,
  arenaPublishedQuerySchema,
} from "@hooma/contracts/arena-passport";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { ArenaPassportService } from "../application/arena-passport.service.js";
import type { ArenaPublicService } from "../application/arena-public.service.js";
import { sendArenaPicture } from "./arena-passport.routes.js";

export function createArenaPublicRouter(
  service: ArenaPublicService,
  passports: ArenaPassportService,
  table: ReturnType<typeof createTeamSeasonStatistics>["table"],
  people: ReturnType<typeof createArenaPersonTable>,
): Router {
  const router = Router();
  router.use((_request, response, next) => {
    // Someone who hides must be gone from the next look, so nothing is kept in between.
    response.set("Cache-Control", "no-store");
    next();
  });
  router.get(
    "/leaderboard/players",
    asyncHandler(async (_request, response) => {
      response.json(await people("players"));
    }),
  );
  router.get(
    "/leaderboard/athletes",
    asyncHandler(async (request, response) => {
      const cursor =
        typeof request.query.cursor === "string" && request.query.cursor.length <= 128
          ? request.query.cursor
          : null;
      response.json(await people("athletes", cursor));
    }),
  );
  router.get(
    "/leaderboard/table",
    asyncHandler(async (request, response) => {
      response.json(await table(fixtureFiltersSchema.parse(request.query)));
    }),
  );
  router.get(
    "/athletes",
    asyncHandler(async (request, response) => {
      response.json(await service.listAthletes(arenaAthleteQuerySchema.parse(request.query)));
    }),
  );
  router.get(
    "/athletes/:username",
    asyncHandler(async (request, response) => {
      response.json(await passports.getPublic(String(request.params.username)));
    }),
  );
  router.get(
    "/athletes/:username/pictures/:mediaId",
    asyncHandler(async (request, response) => {
      const { username, mediaId } = request.params;
      sendArenaPicture(
        response,
        await passports.getPublicPicture(String(username), String(mediaId)),
      );
    }),
  );
  router.get(
    "/gladiators/:username",
    asyncHandler(async (request, response) => {
      response.json(await service.gladiator(String(request.params.username)));
    }),
  );
  router.get(
    "/ranks",
    asyncHandler(async (request, response) => {
      response.json(await service.ranks(arenaRankQuerySchema.parse(request.query).list));
    }),
  );
  router.get(
    "/passports",
    asyncHandler(async (request, response) => {
      response.json(await service.listPassports(arenaPassportListQuerySchema.parse(request.query)));
    }),
  );
  router.get(
    "/passports/published",
    asyncHandler(async (request, response) => {
      const { usernames } = arenaPublishedQuerySchema.parse(request.query);
      response.json(await service.published(usernames));
    }),
  );
  router.get(
    "/challenges",
    asyncHandler(async (request, response) => {
      response.json(
        await service.listChallenges(arenaPublicChallengeQuerySchema.parse(request.query)),
      );
    }),
  );
  return router;
}
