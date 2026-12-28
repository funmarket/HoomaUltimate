import { Router } from "express";
import { arenaSoloLiveCreateSchema } from "@hooma/contracts/arena-solo";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ArenaSoloService } from "../application/arena-solo.service.js";

/** An athlete's own live without an opponent, and the circle of a Jam Cypher. */
export function createArenaSoloRouter(service: ArenaSoloService): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      response.json(await service.getOwn(getAuth(request).userId));
    }),
  );
  router.post(
    "/",
    asyncHandler(async (request, response) => {
      const input = arenaSoloLiveCreateSchema.parse(request.body);
      response.status(201).json(await service.start(getAuth(request).userId, input));
    }),
  );
  router.post(
    "/:id/finish",
    asyncHandler(async (request, response) => {
      await service.finish(getAuth(request).userId, String(request.params.id));
      response.json({ live: false });
    }),
  );
  router.put(
    "/:id/circle",
    asyncHandler(async (request, response) => {
      response.json(await service.stepIn(getAuth(request).userId, String(request.params.id)));
    }),
  );
  router.delete(
    "/:id/circle",
    asyncHandler(async (request, response) => {
      response.json(await service.stepOut(getAuth(request).userId, String(request.params.id)));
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

/** What anyone may watch. */
export function createArenaSoloPublicRouter(service: ArenaSoloService): Router {
  const router = Router();
  router.use((_request, response, next) => {
    // Finished or hidden must be gone at the next look.
    response.set("Cache-Control", "no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (_request, response) => {
      response.json(await service.list());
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
