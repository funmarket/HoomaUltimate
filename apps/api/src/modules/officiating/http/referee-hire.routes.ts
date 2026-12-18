import { Router } from "express";
import { refereeHireCreateSchema, refereeHireDecisionSchema } from "@hooma/contracts/officiating";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PrismaRefereeHire } from "../infrastructure/prisma-referee-hire.js";

export function createRefereeHireRouter(
  hire: PrismaRefereeHire,
  competitionOfficiating: boolean,
): Router {
  const router = Router();
  router.use("/hire", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/hire",
    asyncHandler(async (req, res) => {
      res.json(await hire.list(getAuth(req).userId));
    }),
  );
  router.get(
    "/hire/eligible-fixtures",
    asyncHandler(async (req, res) => {
      res.json(await hire.eligibleFixtures(getAuth(req).userId, competitionOfficiating));
    }),
  );
  router.post(
    "/hire",
    asyncHandler(async (req, res) => {
      res
        .status(201)
        .json(await hire.request(getAuth(req).userId, refereeHireCreateSchema.parse(req.body)));
    }),
  );
  router.post(
    "/hire/:requestId/decision",
    asyncHandler(async (req, res) => {
      res.json(
        await hire.decide(
          getAuth(req).userId,
          String(req.params.requestId),
          refereeHireDecisionSchema.parse(req.body),
        ),
      );
    }),
  );
  return router;
}
