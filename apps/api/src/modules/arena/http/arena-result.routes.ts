import { raw, Router } from "express";
import {
  arenaDisputeResolutionSchema,
  arenaResultProposalCreateSchema,
} from "@hooma/contracts/arena";
import { DEFAULT_INTENDED_HTTP_MAX_BYTES } from "@hooma/media-processing";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ArenaResultService } from "../application/arena-result.service.js";

/** An athlete's report: the scores as headers, the photo as the body. */
export function createArenaResultRouter(service: ArenaResultService): Router {
  const router = Router();
  router.post(
    "/challenges/:challengeId/results",
    raw({ type: "image/*", limit: DEFAULT_INTENDED_HTTP_MAX_BYTES }),
    asyncHandler(async (request, response) => {
      const scores = arenaResultProposalCreateSchema.parse({
        challengerScore: request.header("x-hooma-challenger-score"),
        challengedScore: request.header("x-hooma-challenged-score"),
      });
      response.set("Cache-Control", "private, no-store").json(
        await service.report(getAuth(request).userId, String(request.params.challengeId), {
          ...scores,
          photo: Buffer.isBuffer(request.body) ? request.body : new Uint8Array(),
          contentType: request.header("content-type") ?? "",
        }),
      );
    }),
  );
  return router;
}

/** Disputed results, for platform admins only. */
export function createArenaDisputeAdminRouter(service: ArenaResultService): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      response.json(await service.listDisputes(getAuth(request).userId));
    }),
  );
  router.get(
    "/:challengeId/reports/:revision/photo",
    asyncHandler(async (request, response) => {
      const photo = await service.readProof(
        getAuth(request).userId,
        String(request.params.challengeId),
        Number(request.params.revision) || 0,
      );
      response.type(photo.contentType).send(Buffer.from(photo.body));
    }),
  );
  router.post(
    "/:challengeId/resolve",
    asyncHandler(async (request, response) => {
      await service.resolveDispute(
        getAuth(request).userId,
        String(request.params.challengeId),
        arenaDisputeResolutionSchema.parse(request.body),
      );
      response.json({ resolved: true });
    }),
  );
  return router;
}
