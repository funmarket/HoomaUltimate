import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import type { ApiConfig } from "@hooma/config";
import {
  eventChatMessageSchema,
  eventCheckInSchema,
  eventCreateSchema,
  eventFormationSchema,
  eventLineupManagerSchema,
  eventUpdateSchema,
} from "@hooma/contracts";
import {
  eventDirectionsInputSchema,
  groupPlayReadViewSchema,
  playShareAudienceSchema,
  playShareGroupSchema,
  playRefereeUserSearchQuerySchema,
} from "@hooma/contracts/events";
import { AppError } from "../../../http/errors/app-error.js";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { IdentityService } from "../../identity/application/identity.service.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { resolveAuthentication } from "../../identity/http/auth.middleware.js";
import type { RefereeBoardService } from "../../officiating/application/referee-board.service.js";
import type { EventService } from "../application/event.service.js";
import type { WatchCulturalPosterService } from "../application/watch-cultural-poster.service.js";
import type { WatchMatchLogoService } from "../application/watch-match-logo.service.js";
import type { WatchMatchLogoSlot } from "../application/watch-match-logo.repository.js";

function numberQuery(value: unknown, fallback: number) {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function createEventPublicRouter(
  service: EventService,
  culturalPoster: WatchCulturalPosterService,
  matchLogo: WatchMatchLogoService,
  identity: IdentityService,
  config: ApiConfig,
): Router {
  const router = Router();
  router.get(
    "/:eventId/match-logo/:slot/:mediaId",
    asyncHandler(async (request, response) => {
      const slot = String(request.params.slot) as WatchMatchLogoSlot;
      if (slot !== "teamOne" && slot !== "teamTwo") return response.sendStatus(404);
      const body = await matchLogo.content(
        String(request.params.eventId),
        slot,
        String(request.params.mediaId),
      );
      response.setHeader("cache-control", "private, no-store");
      response.type("image/webp").send(Buffer.from(body));
    }),
  );
  router.get(
    "/:eventId/cultural-poster/:mediaId",
    asyncHandler(async (request, response) => {
      const body = await culturalPoster.content(
        String(request.params.eventId),
        String(request.params.mediaId),
      );
      response.setHeader("cache-control", "private, no-store");
      response.type("image/webp").send(Buffer.from(body));
    }),
  );
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      const type =
        request.query.type === "PLAY" || request.query.type === "WATCH"
          ? request.query.type
          : undefined;
      const communityId =
        typeof request.query.communityId === "string" ? request.query.communityId : undefined;
      const placeId = typeof request.query.placeId === "string" ? request.query.placeId : undefined;
      const cursor = typeof request.query.cursor === "string" ? request.query.cursor : undefined;
      const from =
        typeof request.query.from === "string" ? new Date(request.query.from) : undefined;
      const auth = await resolveAuthentication(request, identity, config);
      response.json(
        await service.listPublic({
          limit: numberQuery(request.query.limit, 30),
          ...(type !== undefined ? { type } : {}),
          ...(communityId !== undefined ? { communityId } : {}),
          ...(placeId !== undefined ? { placeId } : {}),
          ...(cursor !== undefined ? { cursor } : {}),
          ...(from !== undefined ? { from } : {}),
          ...(auth ? { viewerUserId: auth.userId } : {}),
        }),
      );
    }),
  );
  router.get(
    "/:eventId",
    asyncHandler(async (request, response) => {
      response.json(await service.getPublicEvent(String(request.params.eventId)));
    }),
  );
  // Signed-out spectators of a public game: its players, published lineup and venue map.
  router.get(
    "/:eventId/lineup",
    asyncHandler(async (request, response) =>
      response.json(await service.lineup(null, String(request.params.eventId))),
    ),
  );
  router.get(
    "/:eventId/directions",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(await service.getDirectionsVenue(null, String(request.params.eventId)));
    }),
  );
  return router;
}

export function createEventMemberRouter(
  service: EventService,
  culturalPoster: WatchCulturalPosterService,
  matchLogo: WatchMatchLogoService,
  identity: Pick<IdentityService, "searchRefereeAppointmentUsers">,
  playOfficiating: Pick<RefereeBoardService, "state">,
): Router {
  const router = Router();
  router.get(
    "/share-targets",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      response.json({ items: await service.listPlayShareTargets(getAuth(request).userId) });
    }),
  );
  router.get(
    "/shared-with/:kind/:targetId",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      const group = playShareAudienceSchema.parse({
        kind: request.params.kind,
        targetId: request.params.targetId,
      });
      if (group.kind === "EVERYONE")
        throw new AppError(400, "PLAY_SHARE_GROUP_REQUIRED", "Choose a community");
      const view = groupPlayReadViewSchema.parse(request.query.view);
      const { userId } = getAuth(request);
      const items =
        view === "board"
          ? await service.listSharedPlayBoard(userId, group)
          : await service.listSharedPlay(userId, group);
      response.json({ items });
    }),
  );
  router.get(
    "/referee/candidates",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      const { query, eventId, ...scope } = playRefereeUserSearchQuerySchema.parse(request.query);
      const { userId } = getAuth(request);
      if (eventId) {
        const state = await playOfficiating.state(userId, eventId, eventId);
        if (!state.viewer.canManage) {
          throw new AppError(
            403,
            "OFFICIATING_FORBIDDEN",
            "Only the authorized organizer can search for a referee",
          );
        }
        if (state.phase !== "READY") {
          throw new AppError(
            409,
            "OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE",
            "A referee cannot be appointed after kickoff",
          );
        }
      } else {
        await service.requirePlayRefereeSearchAccess(userId, scope);
      }
      response.json(await identity.searchRefereeAppointmentUsers(query));
    }),
  );
  router.put(
    "/:eventId/match-logo/:slot",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const slot = String(request.params.slot) as WatchMatchLogoSlot;
      if (slot !== "teamOne" && slot !== "teamTwo") return response.sendStatus(404);
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      response.json(
        await matchLogo.upload(
          getAuth(request).userId,
          String(request.params.eventId),
          slot,
          body,
          request.get("content-type") ?? "",
        ),
      );
    }),
  );
  router.delete(
    "/:eventId/match-logo/:slot",
    asyncHandler(async (request, response) => {
      const slot = String(request.params.slot) as WatchMatchLogoSlot;
      if (slot !== "teamOne" && slot !== "teamTwo") return response.sendStatus(404);
      await matchLogo.delete(getAuth(request).userId, String(request.params.eventId), slot);
      response.json({ ok: true });
    }),
  );
  router.post(
    "/",
    asyncHandler(async (request, response) =>
      response
        .status(201)
        .json(await service.create(getAuth(request).userId, eventCreateSchema.parse(request.body))),
    ),
  );
  router.get(
    "/invitations/incoming",
    asyncHandler(async (request, response) =>
      response.json(await service.incomingPlayerInvites(getAuth(request).userId)),
    ),
  );
  router.post(
    "/invitations/:inviteId/accept",
    asyncHandler(async (request, response) =>
      response.json(
        await service.acceptPlayerInvite(getAuth(request).userId, String(request.params.inviteId)),
      ),
    ),
  );
  router.post(
    "/invitations/:inviteId/decline",
    asyncHandler(async (request, response) =>
      response.json(
        await service.declinePlayerInvite(getAuth(request).userId, String(request.params.inviteId)),
      ),
    ),
  );
  router.get(
    "/:eventId/previous-players",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.previousPlayersForInvite(
          getAuth(request).userId,
          String(request.params.eventId),
        ),
      );
    }),
  );
  router.post(
    "/:eventId/previous-players/:userId/invitation",
    asyncHandler(async (request, response) =>
      response
        .status(201)
        .json(
          await service.invitePreviousPlayer(
            getAuth(request).userId,
            String(request.params.eventId),
            String(request.params.userId),
          ),
        ),
    ),
  );
  router.get(
    "/:eventId/manage",
    asyncHandler(async (request, response) =>
      response.json(
        await service.getManaged(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  router.get(
    "/:eventId/directions",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await service.getDirectionsVenue(getAuth(request).userId, String(request.params.eventId)),
      );
    }),
  );
  router.post(
    "/:eventId/directions",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      const { origin } = eventDirectionsInputSchema.parse(request.body);
      const controller = new AbortController();
      const cancel = () => controller.abort();
      response.once("close", cancel);
      try {
        const result = await service.getDrivingDirections(
          getAuth(request).userId,
          String(request.params.eventId),
          origin,
          controller.signal,
        );
        if (!controller.signal.aborted) response.json(result);
      } finally {
        response.off("close", cancel);
      }
    }),
  );
  router.patch(
    "/:eventId",
    asyncHandler(async (request, response) =>
      response.json(
        await service.update(
          getAuth(request).userId,
          String(request.params.eventId),
          eventUpdateSchema.parse(request.body),
        ),
      ),
    ),
  );
  router.put(
    "/:eventId/cultural-poster",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      response.json(
        await culturalPoster.upload(
          getAuth(request).userId,
          String(request.params.eventId),
          body,
          request.get("content-type") ?? "",
        ),
      );
    }),
  );
  router.delete(
    "/:eventId/cultural-poster",
    asyncHandler(async (request, response) => {
      await culturalPoster.delete(getAuth(request).userId, String(request.params.eventId));
      response.json({ ok: true });
    }),
  );
  router.get(
    "/:eventId/rsvp",
    asyncHandler(async (request, response) =>
      response.json(
        await service.getMyRsvp(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  router.get(
    "/:eventId/formation-roster",
    asyncHandler(async (request, response) =>
      response.json(
        await service.formationRoster(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  router.post(
    "/:eventId/join",
    asyncHandler(async (request, response) =>
      response.json(await service.join(getAuth(request).userId, String(request.params.eventId))),
    ),
  );
  router.post(
    "/:eventId/reconfirmation",
    asyncHandler(async (request, response) =>
      response.json(
        await service.reconfirm(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  router.delete(
    "/:eventId/rsvp",
    asyncHandler(async (request, response) =>
      response.json(
        await service.cancelRsvp(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  router.post(
    "/:eventId/cancel",
    asyncHandler(async (request, response) =>
      response.json(await service.cancel(getAuth(request).userId, String(request.params.eventId))),
    ),
  );
  router.post(
    "/:eventId/complete",
    asyncHandler(async (request, response) =>
      response.json(
        await service.complete(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  router.get(
    "/:eventId/attendance",
    asyncHandler(async (request, response) =>
      response.json(
        await service.attendance(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  const noShowRoute = (action: "markNoShow" | "clearNoShow" | "markAttended" | "clearAttended") =>
    asyncHandler(async (request, response) => {
      await service[action](
        getAuth(request).userId,
        String(request.params.eventId),
        String(request.params.userId),
      );
      response.status(204).end();
    });
  router.put("/:eventId/attendance/:userId/no-show", noShowRoute("markNoShow"));
  router.delete("/:eventId/attendance/:userId/no-show", noShowRoute("clearNoShow"));
  router.put("/:eventId/attendance/:userId/attended", noShowRoute("markAttended"));
  router.delete("/:eventId/attendance/:userId/attended", noShowRoute("clearAttended"));
  router.get(
    "/:eventId/home-now-share",
    asyncHandler(async (request, response) => {
      response.setHeader("cache-control", "private, no-store");
      response.json(
        await service.playHomeShare(getAuth(request).userId, String(request.params.eventId)),
      );
    }),
  );
  const changeHomeShare = (shared: boolean) =>
    asyncHandler(async (request, response) => {
      await service.playHomeShare(getAuth(request).userId, String(request.params.eventId), shared);
      response.status(204).end();
    });
  router.put("/:eventId/home-now-share", changeHomeShare(true));
  router.delete("/:eventId/home-now-share", changeHomeShare(false));
  router.post(
    "/:eventId/community-share",
    asyncHandler(async (request, response) => {
      const group = playShareGroupSchema.parse(request.body);
      await service.placePlayCommunityShare(
        getAuth(request).userId,
        String(request.params.eventId),
        group,
      );
      response.status(204).end();
    }),
  );
  router.get(
    "/:eventId/lineup",
    asyncHandler(async (request, response) =>
      response.json(await service.lineup(getAuth(request).userId, String(request.params.eventId))),
    ),
  );
  router.put(
    "/:eventId/lineup-manager",
    asyncHandler(async (request, response) =>
      response.json(
        await service.appointLineupManager(
          getAuth(request).userId,
          String(request.params.eventId),
          eventLineupManagerSchema.parse(request.body).userId,
        ),
      ),
    ),
  );
  router.delete(
    "/:eventId/lineup-manager",
    asyncHandler(async (request, response) =>
      response.json(
        await service.removeLineupManager(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  router.get(
    "/:eventId/formations",
    asyncHandler(async (request, response) =>
      response.json(
        await service.listFormations(getAuth(request).userId, String(request.params.eventId)),
      ),
    ),
  );
  router.post(
    "/:eventId/formations",
    asyncHandler(async (request, response) =>
      response
        .status(201)
        .json(
          await service.createFormation(
            getAuth(request).userId,
            String(request.params.eventId),
            eventFormationSchema.parse(request.body),
          ),
        ),
    ),
  );
  router.post(
    "/:eventId/check-in",
    asyncHandler(async (request, response) => {
      const input = eventCheckInSchema.parse(request.body ?? {});
      response.json(
        await service.checkIn(
          getAuth(request).userId,
          String(request.params.eventId),
          input.latitude,
          input.longitude,
        ),
      );
    }),
  );
  router.get(
    "/:eventId/chat",
    asyncHandler(async (request, response) =>
      response.json(await service.chat(getAuth(request).userId, String(request.params.eventId))),
    ),
  );
  router.post(
    "/:eventId/chat/messages",
    asyncHandler(async (request, response) => {
      const input = eventChatMessageSchema.parse(request.body);
      response
        .status(201)
        .json(
          await service.postChat(
            getAuth(request).userId,
            String(request.params.eventId),
            input.body,
          ),
        );
    }),
  );
  return router;
}
