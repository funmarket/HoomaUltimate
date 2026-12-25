import { Router } from "express";
import { arenaEnrollmentShownSchema, arenaEnrollmentUpdateSchema } from "@hooma/contracts/arena";
import {
  arenaChallengeAcceptSchema,
  arenaChallengeCounterSchema,
  arenaChallengeCreateSchema,
  arenaResultProposalCreateSchema,
  arenaResultProposalRespondSchema,
} from "@hooma/contracts/arena";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ArenaEnrollmentService } from "../application/arena-enrollment.service.js";
import type { ArenaChallengeService } from "../application/arena-challenge.service.js";

export function createArenaEnrollmentRouter(
  service: ArenaEnrollmentService,
  challengeService: ArenaChallengeService,
): Router {
  const router = Router();

  router.use("/enrollment", (_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });
  router.use("/challenges", (_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });

  router.get(
    "/challenges",
    asyncHandler(async (request, response) => {
      const cursor = typeof request.query.cursor === "string" ? request.query.cursor : undefined;
      response.json(await challengeService.listMine(getAuth(request).userId, cursor));
    }),
  );
  router.post(
    "/challenges",
    asyncHandler(async (request, response) => {
      const input = arenaChallengeCreateSchema.parse(request.body);
      response.status(201).json(await challengeService.challenge(getAuth(request).userId, input));
    }),
  );
  router.get(
    "/challenges/:challengeId/rivalry",
    asyncHandler(async (request, response) => {
      response.json(
        await challengeService.getRivalry(
          getAuth(request).userId,
          String(request.params.challengeId),
        ),
      );
    }),
  );
  router.get(
    "/challenges/:challengeId",
    asyncHandler(async (request, response) => {
      response.json(
        await challengeService.getMine(getAuth(request).userId, String(request.params.challengeId)),
      );
    }),
  );
  for (const action of ["accept", "decline", "cancel"] as const) {
    router.post(
      `/challenges/:challengeId/${action}`,
      asyncHandler(async (request, response) => {
        response.json(
          await challengeService.transition(
            getAuth(request).userId,
            String(request.params.challengeId),
            action.toUpperCase() as "ACCEPT" | "DECLINE" | "CANCEL",
            // An app from before this choice sends no body, which keeps the challenge private.
            arenaChallengeAcceptSchema.parse(request.body ?? {}).visibility,
          ),
        );
      }),
    );
  }
  router.post(
    "/challenges/:challengeId/make-private",
    asyncHandler(async (request, response) => {
      response.json(
        await challengeService.makePrivate(
          getAuth(request).userId,
          String(request.params.challengeId),
        ),
      );
    }),
  );
  router.post(
    "/challenges/:challengeId/counter",
    asyncHandler(async (request, response) => {
      const input = arenaChallengeCounterSchema.parse(request.body);
      response
        .status(201)
        .json(
          await challengeService.counter(
            getAuth(request).userId,
            String(request.params.challengeId),
            input,
          ),
        );
    }),
  );
  router.post(
    "/challenges/:challengeId/results",
    asyncHandler(async (request, response) => {
      response.json(
        await challengeService.submitResult(
          getAuth(request).userId,
          String(request.params.challengeId),
          arenaResultProposalCreateSchema.parse(request.body),
        ),
      );
    }),
  );
  router.post(
    "/challenges/:challengeId/results/:revision/respond",
    asyncHandler(async (request, response) => {
      const revision = Number(request.params.revision);
      const input = arenaResultProposalRespondSchema.parse({ ...request.body, revision });
      response.json(
        await challengeService.respondToResult(
          getAuth(request).userId,
          String(request.params.challengeId),
          input,
        ),
      );
    }),
  );

  router.get(
    "/enrollment",
    asyncHandler(async (request, response) =>
      response.json(await service.getMine(getAuth(request).userId)),
    ),
  );
  router.put(
    "/enrollment",
    asyncHandler(async (request, response) =>
      response.json(
        await service.saveMine(
          getAuth(request).userId,
          arenaEnrollmentUpdateSchema.parse(request.body),
        ),
      ),
    ),
  );
  router.put(
    "/enrollment/shown",
    asyncHandler(async (request, response) =>
      response.json(
        await service.setShown(
          getAuth(request).userId,
          arenaEnrollmentShownSchema.parse(request.body).shown,
        ),
      ),
    ),
  );
  router.delete(
    "/enrollment",
    asyncHandler(async (request, response) =>
      response.json(await service.withdrawMine(getAuth(request).userId)),
    ),
  );

  return router;
}
