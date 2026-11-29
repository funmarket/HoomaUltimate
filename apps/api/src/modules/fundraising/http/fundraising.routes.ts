import { Buffer } from "node:buffer";
import { raw, Router } from "express";
import {
  fundraiserContributionCreateSchema,
  fundraiserContributionTransitionSchema,
  fundraiserCreateSchema,
  fundraiserListQuerySchema,
  fundraiserStatusUpdateSchema,
  fundraiserUpdateCreateSchema,
  fundraiserUpdateInputSchema,
} from "@hooma/contracts/fundraising";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { FundraisingService } from "../application/fundraising.service.js";
import type { FundraisingMediaService } from "../application/fundraising-media.service.js";

export function createFundraisingPublicRouter(
  service: FundraisingService,
  media: FundraisingMediaService,
): Router {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (req, res) =>
      res.json(await service.listPublic(fundraiserListQuerySchema.parse(req.query))),
    ),
  );
  router.get(
    "/:fundraiserId",
    asyncHandler(async (req, res) =>
      res.json(await service.getPublic(String(req.params.fundraiserId))),
    ),
  );
  router.get(
    "/:fundraiserId/cover/delivery",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(await media.deliveryPublic(String(req.params.fundraiserId)));
    }),
  );
  return router;
}

export function createFundraisingMemberRouter(
  service: FundraisingService,
  media: FundraisingMediaService,
): Router {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (req, res) =>
      res.json(
        await service.listForMember(
          getAuth(req).userId,
          fundraiserListQuerySchema.parse(req.query),
        ),
      ),
    ),
  );
  router.post(
    "/",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(await service.create(getAuth(req).userId, fundraiserCreateSchema.parse(req.body))),
    ),
  );
  router.get(
    "/:fundraiserId",
    asyncHandler(async (req, res) =>
      res.json(await service.getForMember(getAuth(req).userId, String(req.params.fundraiserId))),
    ),
  );
  router.get(
    "/:fundraiserId/cover/delivery",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(await media.deliveryMember(getAuth(req).userId, String(req.params.fundraiserId)));
    }),
  );
  router.put(
    "/:fundraiserId/cover",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await media.uploadCover(
            getAuth(req).userId,
            String(req.params.fundraiserId),
            req.get("content-type") ?? "",
            Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
          ),
        ),
    ),
  );
  router.delete(
    "/:fundraiserId/cover",
    asyncHandler(async (req, res) =>
      res.json(await media.removeCover(getAuth(req).userId, String(req.params.fundraiserId))),
    ),
  );
  router.patch(
    "/:fundraiserId",
    asyncHandler(async (req, res) =>
      res.json(
        await service.update(
          getAuth(req).userId,
          String(req.params.fundraiserId),
          fundraiserUpdateInputSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.post(
    "/:fundraiserId/status",
    asyncHandler(async (req, res) =>
      res.json(
        await service.changeStatus(
          getAuth(req).userId,
          String(req.params.fundraiserId),
          fundraiserStatusUpdateSchema.parse(req.body).status,
        ),
      ),
    ),
  );
  router.post(
    "/:fundraiserId/contributions",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await service.createContribution(
            getAuth(req).userId,
            String(req.params.fundraiserId),
            fundraiserContributionCreateSchema.parse(req.body),
          ),
        ),
    ),
  );
  router.get(
    "/:fundraiserId/contributions",
    asyncHandler(async (req, res) =>
      res.json(
        await service.listContributions(getAuth(req).userId, String(req.params.fundraiserId)),
      ),
    ),
  );
  router.get(
    "/:fundraiserId/my-contributions",
    asyncHandler(async (req, res) =>
      res.json(
        await service.listMyContributions(getAuth(req).userId, String(req.params.fundraiserId)),
      ),
    ),
  );
  router.post(
    "/:fundraiserId/contributions/:contributionId/confirm",
    asyncHandler(async (req, res) =>
      res.json(
        await service.confirmContribution(
          getAuth(req).userId,
          String(req.params.fundraiserId),
          String(req.params.contributionId),
          fundraiserContributionTransitionSchema.parse(req.body).reason,
        ),
      ),
    ),
  );
  router.post(
    "/:fundraiserId/contributions/:contributionId/void",
    asyncHandler(async (req, res) =>
      res.json(
        await service.voidContribution(
          getAuth(req).userId,
          String(req.params.fundraiserId),
          String(req.params.contributionId),
          fundraiserContributionTransitionSchema.parse(req.body).reason,
        ),
      ),
    ),
  );
  router.get(
    "/:fundraiserId/updates",
    asyncHandler(async (req, res) =>
      res.json({
        items: await service.listVisibleUpdates(
          getAuth(req).userId,
          String(req.params.fundraiserId),
        ),
      }),
    ),
  );
  router.post(
    "/:fundraiserId/updates",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await service.createUpdate(
            getAuth(req).userId,
            String(req.params.fundraiserId),
            fundraiserUpdateCreateSchema.parse(req.body),
          ),
        ),
    ),
  );
  return router;
}
