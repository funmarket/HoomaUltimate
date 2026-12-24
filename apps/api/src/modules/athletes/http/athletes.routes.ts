import { drivingDirectionsInputSchema } from "@hooma/contracts/geolocation";
import { Buffer } from "node:buffer";
import {
  athletesCalendarCreateSchema,
  athletesCalendarListQuerySchema,
  athletesCalendarRsvpInputSchema,
  athletesCalendarUpdateSchema,
  athletesCommunityCreateSchema,
  athletesCommunityUpdateSchema,
  athletesJoinRequestListQuerySchema,
  athletesListQuerySchema,
  athletesMemberAddSchema,
  athletesMemberListQuerySchema,
  athletesMemberRoleUpdateSchema,
  athletesPhotoListQuerySchema,
} from "@hooma/contracts/athletes";
import { Router, raw } from "express";
import { z } from "zod";
import type { AthletesIdentityMediaService } from "../application/athletes-identity-media.service.js";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { AthletesCalendarService } from "../application/athletes-calendar.service.js";
import type { AthletesHeroService } from "../application/athletes-hero.service.js";
import type { AthletesPhotoService } from "../application/athletes-photo.service.js";
import type { AthletesService } from "../application/athletes.service.js";

export function createAthletesPublicRouter(
  service: AthletesService,
  heroService: AthletesHeroService,
  identityMedia?: AthletesIdentityMediaService,
): Router {
  const router = Router();
  router.get(
    "/hero/delivery",
    asyncHandler(async (_req, res) => {
      res.setHeader("cache-control", "public, max-age=60");
      res.json(await heroService.delivery());
    }),
  );
  if (identityMedia) {
    router.get(
      "/:id/identity/:slot/content",
      asyncHandler(async (req, res) => {
        const slot = z.enum(["logo", "banner"]).parse(String(req.params.slot));
        const content = await identityMedia.contentPublic(String(req.params.id), slot);
        res.setHeader("cache-control", "private, no-store");
        res.setHeader("cross-origin-resource-policy", "cross-origin");
        res.setHeader("x-content-type-options", "nosniff");
        res.type(content.contentType).send(Buffer.from(content.body));
      }),
    );
  }
  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const query = athletesListQuerySchema.parse(req.query);
      res.json(
        await service.listPublic({
          limit: query.limit,
          ...(query.sport !== undefined ? { sport: query.sport } : {}),
          ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
        }),
      );
    }),
  );
  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      res.json(await service.getPublic(String(req.params.id)));
    }),
  );
  return router;
}

export function createAthletesMemberRouter(
  service: AthletesService,
  photoService: AthletesPhotoService,
  calendarService: AthletesCalendarService,
  identityMedia?: AthletesIdentityMediaService,
): Router {
  const router = Router();
  if (identityMedia) {
    router.post(
      "/:id/identity/:slot/upload",
      raw({ type: "*/*", limit: "5mb" }),
      asyncHandler(async (req, res) => {
        const slot = z.enum(["logo", "banner"]).parse(String(req.params.slot));
        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        res.status(201).json(
          await identityMedia.upload(getAuth(req).userId, String(req.params.id), slot, {
            body,
            contentType: req.get("content-type") ?? "",
          }),
        );
      }),
    );
    router.delete(
      "/:id/identity/:slot",
      asyncHandler(async (req, res) => {
        const slot = z.enum(["logo", "banner"]).parse(String(req.params.slot));
        res.json(
          await identityMedia.removeIdentity(getAuth(req).userId, String(req.params.id), slot),
        );
      }),
    );
  }
  router.post(
    "/",
    asyncHandler(async (req, res) => {
      res
        .status(201)
        .json(
          await service.create(getAuth(req).userId, athletesCommunityCreateSchema.parse(req.body)),
        );
    }),
  );
  router.get(
    "/:athletesCommunityId/calendar",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await calendarService.list(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          athletesCalendarListQuerySchema.parse(req.query),
        ),
      );
    }),
  );
  router.post(
    "/:athletesCommunityId/calendar/media",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (req, res) => {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      res
        .status(201)
        .json(
          await calendarService.uploadMedia(
            getAuth(req).userId,
            String(req.params.athletesCommunityId),
            { contentType: req.get("content-type") ?? "", body },
          ),
        );
    }),
  );
  router.delete(
    "/:athletesCommunityId/calendar/media/:mediaId",
    asyncHandler(async (req, res) => {
      await calendarService.discardPreparedMedia(
        getAuth(req).userId,
        String(req.params.athletesCommunityId),
        String(req.params.mediaId),
      );
      res.json({ ok: true });
    }),
  );
  router.get(
    "/:athletesCommunityId/calendar/:entryId/media/delivery",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await calendarService.mediaDelivery(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          String(req.params.entryId),
        ),
      );
    }),
  );
  router.post(
    "/:athletesCommunityId/calendar",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res
        .status(201)
        .json(
          await calendarService.create(
            getAuth(req).userId,
            String(req.params.athletesCommunityId),
            athletesCalendarCreateSchema.parse(req.body),
          ),
        );
    }),
  );
  router.patch(
    "/:athletesCommunityId/calendar/:entryId",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await calendarService.update(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          String(req.params.entryId),
          athletesCalendarUpdateSchema.parse(req.body),
        ),
      );
    }),
  );
  router.get(
    "/:athletesCommunityId/calendar/:entryId/directions",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await calendarService.getDirectionsVenue(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          String(req.params.entryId),
        ),
      );
    }),
  );
  router.post(
    "/:athletesCommunityId/calendar/:entryId/directions",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      const { origin } = drivingDirectionsInputSchema.parse(req.body);
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once("close", cancel);
      try {
        const result = await calendarService.getDrivingDirections(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          String(req.params.entryId),
          origin,
          controller.signal,
        );
        if (!controller.signal.aborted) res.json(result);
      } finally {
        res.off("close", cancel);
      }
    }),
  );
  router.post(
    "/:athletesCommunityId/calendar/:entryId/cancel",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await calendarService.cancel(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          String(req.params.entryId),
        ),
      );
    }),
  );
  router.put(
    "/:athletesCommunityId/calendar/:entryId/rsvp",
    asyncHandler(async (req, res) => {
      const input = athletesCalendarRsvpInputSchema.parse(req.body);
      res.json(
        await calendarService.setRsvp(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          String(req.params.entryId),
          input.status,
        ),
      );
    }),
  );
  router.get(
    "/:athletesCommunityId/photos",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await photoService.list(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          athletesPhotoListQuerySchema.parse(req.query),
        ),
      );
    }),
  );
  router.post(
    "/:athletesCommunityId/photos",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (req, res) => {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      res.status(201).json(
        await photoService.upload(getAuth(req).userId, String(req.params.athletesCommunityId), {
          contentType: req.get("content-type") ?? "",
          body,
        }),
      );
    }),
  );
  router.get(
    "/:athletesCommunityId/photos/:photoId/delivery",
    asyncHandler(async (req, res) => {
      res.setHeader("cache-control", "private, no-store");
      res.json(
        await photoService.delivery(
          getAuth(req).userId,
          String(req.params.athletesCommunityId),
          String(req.params.photoId),
        ),
      );
    }),
  );
  router.delete(
    "/:athletesCommunityId/photos/:photoId",
    asyncHandler(async (req, res) => {
      await photoService.delete(
        getAuth(req).userId,
        String(req.params.athletesCommunityId),
        String(req.params.photoId),
      );
      res.json({ ok: true });
    }),
  );
  router.get(
    "/:id",
    asyncHandler(async (req, res) =>
      res.json(await service.getPublic(String(req.params.id), getAuth(req).userId)),
    ),
  );
  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      res.json(
        await service.update(
          getAuth(req).userId,
          String(req.params.id),
          athletesCommunityUpdateSchema.parse(req.body),
        ),
      );
    }),
  );
  router.delete(
    "/:id",
    asyncHandler(async (req, res) =>
      res.json(await service.archive(getAuth(req).userId, String(req.params.id))),
    ),
  );
  router.post(
    "/:id/join",
    asyncHandler(async (req, res) => {
      const result = await service.join(getAuth(req).userId, String(req.params.id));
      res.status(result.status === "PENDING" ? 202 : 201).json(result);
    }),
  );
  router.get(
    "/:id/join-request",
    asyncHandler(async (req, res) =>
      res.json(await service.myJoinRequest(getAuth(req).userId, String(req.params.id))),
    ),
  );
  router.delete(
    "/:id/join-request",
    asyncHandler(async (req, res) =>
      res.json(await service.cancelJoinRequest(getAuth(req).userId, String(req.params.id))),
    ),
  );
  router.get(
    "/:id/join-requests",
    asyncHandler(async (req, res) => {
      const query = athletesJoinRequestListQuerySchema.parse(req.query);
      res.json(
        await service.joinRequests(getAuth(req).userId, String(req.params.id), {
          limit: query.limit,
          ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
        }),
      );
    }),
  );
  router.post(
    "/:id/join-requests/:userId/approve",
    asyncHandler(async (req, res) =>
      res.json(
        await service.approveJoinRequest(
          getAuth(req).userId,
          String(req.params.id),
          String(req.params.userId),
        ),
      ),
    ),
  );
  router.post(
    "/:id/join-requests/:userId/decline",
    asyncHandler(async (req, res) =>
      res.json(
        await service.declineJoinRequest(
          getAuth(req).userId,
          String(req.params.id),
          String(req.params.userId),
        ),
      ),
    ),
  );
  router.get(
    "/:id/members",
    asyncHandler(async (req, res) => {
      const query = athletesMemberListQuerySchema.parse(req.query);
      res.json(
        await service.members(getAuth(req).userId, String(req.params.id), {
          limit: query.limit,
          ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
        }),
      );
    }),
  );
  router.post(
    "/:id/members",
    asyncHandler(async (req, res) => {
      const input = athletesMemberAddSchema.parse(req.body);
      res
        .status(201)
        .json(await service.addMember(getAuth(req).userId, String(req.params.id), input.username));
    }),
  );
  router.delete(
    "/:id/members/:userId",
    asyncHandler(async (req, res) =>
      res.json(
        await service.removeMember(
          getAuth(req).userId,
          String(req.params.id),
          String(req.params.userId),
        ),
      ),
    ),
  );
  router.patch(
    "/:id/members/:userId/role",
    asyncHandler(async (req, res) => {
      const input = athletesMemberRoleUpdateSchema.parse(req.body);
      res.json(
        await service.setRole(
          getAuth(req).userId,
          String(req.params.id),
          String(req.params.userId),
          input.role,
        ),
      );
    }),
  );
  return router;
}
