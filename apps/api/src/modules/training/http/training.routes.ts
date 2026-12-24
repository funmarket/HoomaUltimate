import { Router } from "express";
import { z } from "zod";
import { trainingSessionCreateSchema, trainingSetInputSchema } from "@hooma/contracts/training";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { TrainingService } from "../application/training.service.js";

const setIdSchema = z.string().uuid();

export function createTrainingRouter(service: TrainingService): Router {
  const router = Router();

  router.use((_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });

  router.get(
    "/sets",
    asyncHandler(async (request, response) => {
      response.json(await service.listSets(getAuth(request).userId));
    }),
  );
  // The app names a new training itself, so repeating a save after a lost answer is harmless.
  router.put(
    "/sets/:setId",
    asyncHandler(async (request, response) => {
      response.json(
        await service.saveSet(
          getAuth(request).userId,
          setIdSchema.parse(request.params.setId),
          trainingSetInputSchema.parse(request.body),
        ),
      );
    }),
  );
  router.delete(
    "/sets/:setId",
    asyncHandler(async (request, response) => {
      await service.deleteSet(getAuth(request).userId, String(request.params.setId));
      response.status(204).end();
    }),
  );

  router.get(
    "/sessions",
    asyncHandler(async (request, response) => {
      const cursor = typeof request.query.cursor === "string" ? request.query.cursor : undefined;
      response.json(await service.listSessions(getAuth(request).userId, cursor));
    }),
  );
  router.post(
    "/sessions",
    asyncHandler(async (request, response) => {
      const input = trainingSessionCreateSchema.parse(request.body);
      response.status(201).json(await service.saveSession(getAuth(request).userId, input));
    }),
  );
  router.delete(
    "/sessions/:sessionId",
    asyncHandler(async (request, response) => {
      await service.deleteSession(getAuth(request).userId, String(request.params.sessionId));
      response.status(204).end();
    }),
  );

  return router;
}
