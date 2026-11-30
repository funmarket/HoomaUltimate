import { Router } from "express";
import {
  pitchApplicationSchema,
  pitchOperationalProfileUpdateSchema,
  pitchPlaceSuggestionSchema,
  pitchResourceCreateSchema,
  pitchResourceUpdateSchema,
} from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ApprovedPitchReader } from "../application/approved-pitch.reader.js";
import type { PitchOwnerService } from "../application/pitch-owner.service.js";
import type { PitchResourceService } from "../application/pitch-resource.service.js";
import { PitchResourceError } from "../application/pitch-resource.error.js";
import type { PitchSuggestionService } from "../application/pitch-suggestion.service.js";
import { AppError } from "../../../http/errors/app-error.js";

async function mapPitchResourceError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof PitchResourceError) {
      throw new AppError(error.statusCode, error.code, error.message);
    }
    throw error;
  }
}

export function createPitchPublicRouter(reader: ApprovedPitchReader): Router {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (_request, response) => response.json(await reader.listApproved())),
  );
  router.get(
    "/:placeId",
    asyncHandler(async (request, response) => {
      response.json(await reader.getApproved(String(request.params.placeId)));
    }),
  );
  return router;
}

export function createPitchMemberRouter(
  suggestions: PitchSuggestionService,
  owner: PitchOwnerService,
  resources: PitchResourceService,
): Router {
  const router = Router();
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
    "/:placeId/manage",
    asyncHandler(async (request, response) => {
      response.json(
        await owner.getManagementState(getAuth(request).userId, String(request.params.placeId)),
      );
    }),
  );
  router.patch(
    "/:placeId/manage",
    asyncHandler(async (request, response) => {
      response.json(
        await owner.updateApprovedProfile(
          getAuth(request).userId,
          String(request.params.placeId),
          pitchOperationalProfileUpdateSchema.parse(request.body),
        ),
      );
    }),
  );
  router.get(
    "/:placeId/resources",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          resources.listResources(getAuth(request).userId, String(request.params.placeId)),
        ),
      );
    }),
  );
  router.post(
    "/:placeId/resources",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await mapPitchResourceError(() =>
            resources.createResource(
              getAuth(request).userId,
              String(request.params.placeId),
              pitchResourceCreateSchema.parse(request.body),
            ),
          ),
        );
    }),
  );
  router.patch(
    "/:placeId/resources/:resourceId",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          resources.updateResource(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
            pitchResourceUpdateSchema.parse(request.body),
          ),
        ),
      );
    }),
  );
  router.delete(
    "/:placeId/resources/:resourceId",
    asyncHandler(async (request, response) => {
      response.json(
        await mapPitchResourceError(() =>
          resources.archiveResource(
            getAuth(request).userId,
            String(request.params.placeId),
            String(request.params.resourceId),
          ),
        ),
      );
    }),
  );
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
  return router;
}
