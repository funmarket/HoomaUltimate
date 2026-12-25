import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import { z } from "zod";
import {
  rideDriverCardContextSchema,
  rideDriverDisplaySlotSchema,
  rideDriverRegistrationSlotSchema,
  rideDriverReportInputSchema,
} from "@hooma/contracts/rides";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RideDriverCardService } from "../application/ride-driver-card.service.js";
import type { RideDriverProfileService } from "../application/ride-driver-profile.service.js";

const reviewRevisionSchema = z.string().regex(/^[0-9a-f]{64}$/);

function context(kind: string, id: string) {
  return rideDriverCardContextSchema.parse(
    kind === "OFFER_PARTICIPATION" ? { kind, participationId: id } : { kind, responseId: id },
  );
}

export function createRideDriverCardMemberRouter(card: RideDriverCardService): Router {
  const router = Router();
  router.get(
    "/driver-card/:kind/:contextId",
    asyncHandler(async (req, res) => {
      res
        .set("cache-control", "private, no-store")
        .json(
          await card.card(
            getAuth(req).userId,
            context(String(req.params.kind), String(req.params.contextId)),
          ),
        );
    }),
  );
  router.get(
    "/driver-card/:kind/:contextId/photos/:slot",
    asyncHandler(async (req, res) => {
      const photo = await card.photo(
        getAuth(req).userId,
        context(String(req.params.kind), String(req.params.contextId)),
        rideDriverDisplaySlotSchema.parse(req.params.slot),
      );
      res
        .type(photo.contentType)
        .set("cache-control", "private, no-store")
        .set("x-content-type-options", "nosniff")
        .set("content-length", String(photo.sizeBytes))
        .send(Buffer.from(photo.body));
    }),
  );
  router.post(
    "/driver-card/:kind/:contextId/reports",
    asyncHandler(async (req, res) => {
      const body = rideDriverReportInputSchema.parse(req.body);
      res
        .status(201)
        .set("cache-control", "private, no-store")
        .json(
          await card.report(
            getAuth(req).userId,
            context(String(req.params.kind), String(req.params.contextId)),
            body,
          ),
        );
    }),
  );
  return router;
}

export function createRideDriverCardAdminRouter(
  card: RideDriverCardService,
  profile: RideDriverProfileService,
): Router {
  const router = Router();
  router.get(
    "/reports",
    asyncHandler(async (req, res) => {
      res
        .set("cache-control", "private, no-store")
        .json(
          await card.adminReports(
            getAuth(req).userId,
            typeof req.query.cursor === "string" ? req.query.cursor : null,
            Number(req.query.limit ?? 25),
          ),
        );
    }),
  );
  router.post(
    "/reports/:reportId/review",
    asyncHandler(async (req, res) => {
      res.json(await card.reviewReport(getAuth(req).userId, String(req.params.reportId)));
    }),
  );
  router.get(
    "/display-review",
    asyncHandler(async (req, res) => {
      res
        .set("cache-control", "private, no-store")
        .json(
          await card.displayReviewQueue(
            getAuth(req).userId,
            typeof req.query.cursor === "string" ? req.query.cursor : null,
            Number(req.query.limit ?? 25),
          ),
        );
    }),
  );
  router.get(
    "/display-review/:userId/evidence/:slot",
    asyncHandler(async (req, res) => {
      const slot = rideDriverRegistrationSlotSchema.parse(req.params.slot);
      const photo = await profile.adminRegistrationPhoto(
        getAuth(req).userId,
        String(req.params.userId),
        slot,
        reviewRevisionSchema.parse(req.query.revision),
      );
      res
        .type(photo.contentType)
        .set("cache-control", "private, no-store")
        .set("x-content-type-options", "nosniff")
        .set("content-length", String(photo.sizeBytes))
        .send(Buffer.from(photo.body));
    }),
  );
  router.post(
    "/display-review/:userId/:slot/approve",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (req, res) => {
      const slot = rideDriverDisplaySlotSchema.parse(req.params.slot);
      const body = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array();
      res
        .status(201)
        .set("cache-control", "private, no-store")
        .json(
          await card.approveDisplayPhoto(
            getAuth(req).userId,
            String(req.params.userId),
            slot,
            reviewRevisionSchema.parse(req.query.revision),
            { contentType: req.header("content-type") ?? "", body },
          ),
        );
    }),
  );
  return router;
}
