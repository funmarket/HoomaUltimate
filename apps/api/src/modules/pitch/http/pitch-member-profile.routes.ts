import type { Router } from "express";
import {
  pitchApplicationSchema,
  pitchListingSummaryUpdateSchema,
  pitchPlaceSuggestionSchema,
} from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchMemberRouteDependencies } from "./pitch-route-dependencies.js";

export function registerPitchProfileRoutes(
  router: Router,
  { suggestions, owner }: Pick<PitchMemberRouteDependencies, "suggestions" | "owner">,
): void {
  router.post(
    "/suggestions",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await suggestions.suggest(
            getAuth(request).userId,
            pitchPlaceSuggestionSchema.parse(request.body),
          ),
        );
    }),
  );
  router.get(
    "/:placeId/listing-editor",
    asyncHandler(async (request, response) => {
      response.json(
        await owner.getListingEditor(getAuth(request).userId, String(request.params.placeId)),
      );
    }),
  );
  router.patch(
    "/:placeId/listing-summary",
    asyncHandler(async (request, response) => {
      response.json(
        await owner.updateListingSummary(
          getAuth(request).userId,
          String(request.params.placeId),
          pitchListingSummaryUpdateSchema.parse(request.body),
        ),
      );
    }),
  );
  router.patch(
    "/:placeId/manage",
    asyncHandler(async (request, response) => {
      // Legacy compatibility (ADR-073): the retired rate/currency keys are stripped by the schema.
      response.json(
        await owner.updateApprovedProfile(
          getAuth(request).userId,
          String(request.params.placeId),
          pitchApplicationSchema.parse(request.body),
        ),
      );
    }),
  );
  router.get(
    "/:placeId/manage",
    asyncHandler(async (request, response) => {
      response.json(
        await owner.getManagementState(getAuth(request).userId, String(request.params.placeId)),
      );
    }),
  );
}

export function registerPitchApplicationRoutes(
  router: Router,
  { owner }: Pick<PitchMemberRouteDependencies, "owner">,
): void {
  router.post(
    "/:placeId/applications",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await owner.submitRevision(
            getAuth(request).userId,
            String(request.params.placeId),
            pitchApplicationSchema.parse(request.body),
          ),
        );
    }),
  );
}
