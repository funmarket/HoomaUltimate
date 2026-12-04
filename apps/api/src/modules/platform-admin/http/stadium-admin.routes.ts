import { Router } from "express";
import { stadiumPlaceQuerySchema, stadiumSubmissionSchema } from "@hooma/contracts/places";
import { moderationDecisionSchema } from "@hooma/contracts/platform-admin";
import { AppError } from "../../../http/errors/app-error.js";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { StadiumClassificationService } from "../../places/application/stadium-classification.service.js";

export function createStadiumAdminRouter(service: StadiumClassificationService): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      response.json(await service.reviewQueue(getAuth(request).userId));
    }),
  );
  router.get(
    "/places",
    asyncHandler(async (request, response) => {
      const { query } = stadiumPlaceQuerySchema.parse(request.query);
      response.json(await service.searchPlaces(getAuth(request).userId, query));
    }),
  );
  router.post(
    "/",
    asyncHandler(async (request, response) => {
      const outcome = await service.submit(
        getAuth(request).userId,
        stadiumSubmissionSchema.parse(request.body),
      );
      if (outcome === "PLACE_UNAVAILABLE") throw unavailablePlace();
      if (outcome === "ALREADY_QUEUED_OR_APPROVED") {
        throw new AppError(
          409,
          "STADIUM_ALREADY_QUEUED_OR_APPROVED",
          "This Place already has a pending or approved stadium classification",
        );
      }
      response.status(201).json({ ok: true });
    }),
  );
  router.post(
    "/:reviewId/decision",
    asyncHandler(async (request, response) => {
      const { decision, note } = moderationDecisionSchema.parse(request.body);
      const outcome = await service.review(
        getAuth(request).userId,
        String(request.params.reviewId),
        { decision, note: note ?? null },
      );
      if (outcome === "PLACE_UNAVAILABLE") throw unavailablePlace();
      if (outcome === "POSSIBLE_DUPLICATE") {
        throw new AppError(
          409,
          "STADIUM_POSSIBLE_DUPLICATE",
          "Resolve the canonical Place match before approving this stadium",
        );
      }
      if (outcome === "NOT_PENDING") {
        throw new AppError(
          409,
          "STADIUM_REVIEW_NOT_PENDING",
          "This stadium review is no longer pending",
        );
      }
      response.json({ ok: true });
    }),
  );
  return router;
}

function unavailablePlace() {
  return new AppError(
    409,
    "STADIUM_PLACE_UNAVAILABLE",
    "Only an approved, non-archived Place can receive a stadium classification",
  );
}
