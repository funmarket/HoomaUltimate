import { Router, type Request } from "express";
import {
  arenaResultAnswerSchema,
  arenaScoresSchema,
  arenaSettleSchema,
  type ArenaChallenge,
} from "@hooma/contracts/arena";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ArenaResultService } from "../application/arena-result.service.js";

/** What an athlete does about the end of their own challenge. */
export function createArenaResultRouter(service: ArenaResultService): Router {
  const router = Router();
  const on = (
    path: string,
    act: (userId: string, challengeId: string, request: Request) => Promise<ArenaChallenge>,
  ) =>
    router.post(
      `/challenges/:challengeId/${path}`,
      asyncHandler(async (request, response) => {
        response
          .set("Cache-Control", "private, no-store")
          .json(await act(getAuth(request).userId, String(request.params.challengeId), request));
      }),
    );
  on("results", (userId, id, { body }) =>
    service.report(userId, id, arenaScoresSchema.parse(body)),
  );
  on("results/answer", (userId, id, { body }) =>
    service.answer(userId, id, arenaResultAnswerSchema.parse(body)),
  );
  on("settle", (userId, id, { body }) =>
    service.proposeSettle(userId, id, arenaSettleSchema.parse(body).startsAt),
  );
  on("settle/accept", (userId, id, { body }) =>
    service.acceptSettle(userId, id, arenaSettleSchema.parse(body).startsAt),
  );
  on("time", (userId, id, { body }) =>
    service.proposeTime(userId, id, arenaSettleSchema.parse(body).startsAt),
  );
  on("time/accept", (userId, id, { body }) =>
    service.acceptTime(userId, id, arenaSettleSchema.parse(body).startsAt),
  );
  on("time/refuse", (userId, id) => service.refuseTime(userId, id));
  on("settle/leave", (userId, id) => service.leave(userId, id));
  return router;
}
