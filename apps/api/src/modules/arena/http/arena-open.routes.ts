import { Router } from "express";
import { arenaChallengeAcceptSchema } from "@hooma/contracts/arena";
import { arenaOpenChallengeCreateSchema, arenaOpenChooseSchema } from "@hooma/contracts/arena-open";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ArenaOpenService } from "../application/arena-open.service.js";

/** Posting a challenge without an opponent, and answering one. */
export function createArenaOpenRouter(service: ArenaOpenService): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      response.json(await service.listOwn(getAuth(request).userId));
    }),
  );
  router.post(
    "/",
    asyncHandler(async (request, response) => {
      const input = arenaOpenChallengeCreateSchema.parse(request.body);
      response.status(201).json(await service.post(getAuth(request).userId, input));
    }),
  );
  router.get(
    "/:id",
    asyncHandler(async (request, response) => {
      response.json(await service.get(getAuth(request).userId, String(request.params.id)));
    }),
  );
  router.delete(
    "/:id",
    asyncHandler(async (request, response) => {
      await service.takeDown(getAuth(request).userId, String(request.params.id));
      response.json({ open: false });
    }),
  );
  router.post(
    "/:id/take",
    asyncHandler(async (request, response) => {
      response.json(await service.take(getAuth(request).userId, String(request.params.id)));
    }),
  );
  router.delete(
    "/:id/take",
    asyncHandler(async (request, response) => {
      response.json(await service.leave(getAuth(request).userId, String(request.params.id)));
    }),
  );
  router.post(
    "/:id/choose",
    asyncHandler(async (request, response) => {
      const { username } = arenaOpenChooseSchema.parse(request.body);
      response.json(
        await service.choose(getAuth(request).userId, String(request.params.id), username),
      );
    }),
  );
  router.post(
    "/:id/accept",
    asyncHandler(async (request, response) => {
      const { visibility } = arenaChallengeAcceptSchema.parse(request.body ?? {});
      response.json(
        await service.accept(getAuth(request).userId, String(request.params.id), visibility),
      );
    }),
  );
  router.post(
    "/:id/report",
    asyncHandler(async (request, response) => {
      await service.report(getAuth(request).userId, String(request.params.id));
      response.json({ reported: true });
    }),
  );
  return router;
}

/** What anyone may see of them, signed in or not. */
export function createArenaOpenPublicRouter(service: ArenaOpenService): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      const { cursor } = request.query;
      response.json(await service.listForEveryone(typeof cursor === "string" ? cursor : undefined));
    }),
  );
  router.get(
    "/:id",
    asyncHandler(async (request, response) => {
      response.json(await service.getPublic(String(request.params.id)));
    }),
  );
  return router;
}
