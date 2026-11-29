import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import {
  donationClaimCreateSchema,
  donationListQuerySchema,
  donationOfferCreateSchema,
} from "@hooma/contracts/donations";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { DonationService } from "../application/donation.service.js";
import type { DonationMediaService } from "../application/donation-media.service.js";

export function createDonationPublicRouter(
  service: DonationService,
  media: DonationMediaService,
): Router {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (req, res) =>
      res.json(await service.listPublic(donationListQuerySchema.parse(req.query))),
    ),
  );
  router.get(
    "/:donationId/images/:imageId/delivery",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await media.deliveryPublic(String(req.params.donationId), String(req.params.imageId)),
      );
    }),
  );
  router.get(
    "/:donationId",
    asyncHandler(async (req, res) =>
      res.json(await service.getPublic(String(req.params.donationId))),
    ),
  );
  return router;
}

export function createDonationMemberRouter(
  service: DonationService,
  media: DonationMediaService,
): Router {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (req, res) =>
      res.json(
        await service.listForMember(getAuth(req).userId, donationListQuerySchema.parse(req.query)),
      ),
    ),
  );
  router.post(
    "/",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(await service.create(getAuth(req).userId, donationOfferCreateSchema.parse(req.body))),
    ),
  );
  router.get(
    "/:donationId/pickup",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(await service.pickupAddress(getAuth(req).userId, String(req.params.donationId)));
    }),
  );
  router.get(
    "/:donationId/images/:imageId/delivery",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await media.deliveryMember(
          getAuth(req).userId,
          String(req.params.donationId),
          String(req.params.imageId),
        ),
      );
    }),
  );
  router.put(
    "/:donationId/images",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await media.upload(
            getAuth(req).userId,
            String(req.params.donationId),
            req.get("content-type") ?? "",
            Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
          ),
        ),
    ),
  );
  router.post(
    "/:donationId/images/external",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await media.addExternal(getAuth(req).userId, String(req.params.donationId), req.body),
        ),
    ),
  );
  router.patch(
    "/:donationId/images/order",
    asyncHandler(async (req, res) =>
      res.json(await media.reorder(getAuth(req).userId, String(req.params.donationId), req.body)),
    ),
  );
  router.delete(
    "/:donationId/images/:imageId",
    asyncHandler(async (req, res) =>
      res.json(
        await media.remove(
          getAuth(req).userId,
          String(req.params.donationId),
          String(req.params.imageId),
        ),
      ),
    ),
  );
  router.post(
    "/:donationId/claims",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await service.createClaim(
            getAuth(req).userId,
            String(req.params.donationId),
            donationClaimCreateSchema.parse(req.body),
          ),
        ),
    ),
  );
  router.get(
    "/:donationId/claims",
    asyncHandler(async (req, res) =>
      res.json(await service.listClaims(getAuth(req).userId, String(req.params.donationId))),
    ),
  );
  router.post(
    "/:donationId/claims/:claimId/accept",
    asyncHandler(async (req, res) =>
      res.json(
        await service.acceptClaim(
          getAuth(req).userId,
          String(req.params.donationId),
          String(req.params.claimId),
        ),
      ),
    ),
  );
  router.post(
    "/:donationId/claims/:claimId/decline",
    asyncHandler(async (req, res) =>
      res.json(
        await service.declineClaim(
          getAuth(req).userId,
          String(req.params.donationId),
          String(req.params.claimId),
        ),
      ),
    ),
  );
  router.post(
    "/:donationId/claims/:claimId/withdraw",
    asyncHandler(async (req, res) =>
      res.json(
        await service.withdrawClaim(
          getAuth(req).userId,
          String(req.params.donationId),
          String(req.params.claimId),
        ),
      ),
    ),
  );
  router.post(
    "/:donationId/claims/:claimId/fulfill",
    asyncHandler(async (req, res) =>
      res.json(
        await service.fulfillClaim(
          getAuth(req).userId,
          String(req.params.donationId),
          String(req.params.claimId),
        ),
      ),
    ),
  );
  router.post(
    "/:donationId/cancel",
    asyncHandler(async (req, res) =>
      res.json(await service.cancel(getAuth(req).userId, String(req.params.donationId))),
    ),
  );
  router.get(
    "/:donationId",
    asyncHandler(async (req, res) =>
      res.json(await service.getForMember(getAuth(req).userId, String(req.params.donationId))),
    ),
  );
  return router;
}
