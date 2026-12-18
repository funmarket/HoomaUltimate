import { Router } from "express";
import {
  privateRefereeFixtureCreateSchema,
  privateRefereeParticipantAddSchema,
} from "@hooma/contracts/officiating";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PrismaPrivateRefereeFixture } from "../infrastructure/prisma-private-referee-fixture.js";

export function createPrivateRefereeFixtureRouter(fixtures: PrismaPrivateRefereeFixture): Router {
  const router = Router();
  router.post(
    "/private",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      const fixture = await fixtures.create(
        getAuth(req).userId,
        privateRefereeFixtureCreateSchema.parse(req.body),
      );
      res.status(201).json(fixture);
    }),
  );
  router.post(
    "/private/:fixtureId/participants",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res
        .status(201)
        .json(
          await fixtures.addParticipant(
            getAuth(req).userId,
            String(req.params.fixtureId),
            privateRefereeParticipantAddSchema.parse(req.body),
          ),
        );
    }),
  );
  router.patch(
    "/private/:fixtureId/participants/:participantId/anonymize",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res.json(
        await fixtures.anonymize(
          getAuth(req).userId,
          String(req.params.fixtureId),
          String(req.params.participantId),
        ),
      );
    }),
  );
  return router;
}
