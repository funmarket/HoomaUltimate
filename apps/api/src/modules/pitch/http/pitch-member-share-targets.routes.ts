import type { Router } from "express";
import {
  pitchBoardTargetTypeSchema,
  pitchGroupReadViewSchema,
  pitchProposalRsvpInputSchema,
  pitchShareTargetSchema,
  pitchShareTargetTypeSchema,
} from "@hooma/contracts/pitch";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PitchShareTargetService } from "../application/pitch-share-target.service.js";
import { mapPitchResourceError } from "./pitch-route-support.js";

export function registerPitchShareTargetRoutes(
  router: Router,
  shareTargets: PitchShareTargetService,
): void {
  router.get(
    "/bookings/:bookingId/share-targets",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          shareTargets.listBookingTargets(
            getAuth(request).userId,
            String(request.params.bookingId),
          ),
        ),
      ),
    ),
  );
  router.post(
    "/bookings/:bookingId/share-targets",
    asyncHandler(async (request, response) =>
      response
        .status(201)
        .json(
          await mapPitchResourceError(() =>
            shareTargets.shareWithGroup(
              getAuth(request).userId,
              String(request.params.bookingId),
              pitchShareTargetSchema.parse(request.body),
            ),
          ),
        ),
    ),
  );
  router.delete(
    "/bookings/:bookingId/share-targets",
    asyncHandler(async (request, response) =>
      response.json(
        await mapPitchResourceError(() =>
          shareTargets.stopSharingWithGroup(
            getAuth(request).userId,
            String(request.params.bookingId),
            pitchShareTargetSchema.parse(request.body),
          ),
        ),
      ),
    ),
  );
  router.get(
    "/share-targets/:targetType/:targetId/bookings",
    asyncHandler(async (request, response) => {
      const { userId } = getAuth(request);
      const targetType = String(request.params.targetType).toUpperCase();
      const targetId = String(request.params.targetId);
      const view = pitchGroupReadViewSchema.parse(request.query.view);
      if (view === "board") {
        response.setHeader("cache-control", "private, no-store");
        const boardTarget = pitchBoardTargetTypeSchema.parse(targetType);
        response.json(
          await mapPitchResourceError(() =>
            shareTargets.listBoardCards(userId, boardTarget, targetId),
          ),
        );
        return;
      }
      const legacyTarget = pitchShareTargetTypeSchema.parse(targetType);
      response.json(
        await mapPitchResourceError(() =>
          shareTargets.listGroupCards(userId, legacyTarget, targetId),
        ),
      );
    }),
  );
  const pinRoute = (action: "pinCard" | "unpinCard") =>
    asyncHandler(async (request, response) => {
      await mapPitchResourceError(() =>
        shareTargets[action](
          getAuth(request).userId,
          pitchShareTargetTypeSchema.parse(String(request.params.targetType).toUpperCase()),
          String(request.params.targetId),
          String(request.params.cardId),
        ),
      );
      response.status(204).end();
    });
  router.put("/share-targets/:targetType/:targetId/bookings/:cardId/pin", pinRoute("pinCard"));
  router.delete("/share-targets/:targetType/:targetId/bookings/:cardId/pin", pinRoute("unpinCard"));
  router.put(
    "/share-targets/athletes/:athletesId/bookings/:cardId/rsvp",
    asyncHandler(async (request, response) => {
      await mapPitchResourceError(() =>
        shareTargets.answerProposal(
          getAuth(request).userId,
          String(request.params.athletesId),
          String(request.params.cardId),
          pitchProposalRsvpInputSchema.parse(request.body).status,
        ),
      );
      response.status(204).end();
    }),
  );
  router.post(
    "/share-targets/athletes/:athletesId/bookings/:cardId/calendar",
    asyncHandler(async (request, response) =>
      response
        .status(201)
        .json(
          await mapPitchResourceError(() =>
            shareTargets.promoteProposal(
              getAuth(request).userId,
              String(request.params.athletesId),
              String(request.params.cardId),
            ),
          ),
        ),
    ),
  );
}
