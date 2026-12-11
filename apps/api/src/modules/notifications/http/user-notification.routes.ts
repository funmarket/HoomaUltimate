import {
  notificationInboxViewQuerySchema,
  notificationListQuerySchema,
} from "@hooma/contracts/notifications";
import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { UserNotificationService } from "../application/user-notification.service.js";

import type { WhistleService } from "../../whistle/application/whistle.service.js";
import { UserNotificationError } from "../domain/user-notification-error.js";

export function createUserNotificationRouter(
  service: UserNotificationService,
  whistle: Pick<WhistleService, "resolveNotificationConversation" | "listNotificationConversation">,
): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      const query = notificationListQuerySchema.parse(request.query);
      response.json(await service.listForRecipient(getAuth(request).userId, query));
    }),
  );
  router.get(
    "/:notificationId/whistle-action",
    asyncHandler(async (request, response) => {
      const userId = getAuth(request).userId;
      const notice = await service.requireWhistleNotice(
        userId,
        String(request.params.notificationId),
      );
      const action = await whistle.resolveNotificationConversation(userId, notice);
      if (!action) {
        throw new UserNotificationError("USER_NOTIFICATION_NOT_FOUND", "Notification not found");
      }
      response.json(action);
    }),
  );
  router.get(
    "/:notificationId/whistle",
    asyncHandler(async (request, response) => {
      const userId = getAuth(request).userId;
      const notice = await service.requireWhistleNotice(
        userId,
        String(request.params.notificationId),
      );
      const cursor = typeof request.query.cursor === "string" ? request.query.cursor : undefined;
      const result = await whistle.listNotificationConversation(userId, notice, cursor);
      if (!result) {
        throw new UserNotificationError("USER_NOTIFICATION_NOT_FOUND", "Notification not found");
      }
      response.json(result);
    }),
  );
  router.post(
    "/read-all",
    asyncHandler(async (request, response) => {
      const { view } = notificationInboxViewQuerySchema.parse(request.query);
      response.json(await service.markAllRead(getAuth(request).userId, view));
    }),
  );
  router.post(
    "/:notificationId/read",
    asyncHandler(async (request, response) => {
      const { view } = notificationInboxViewQuerySchema.parse(request.query);
      response.json(
        await service.markRead(
          getAuth(request).userId,
          String(request.params.notificationId),
          view,
        ),
      );
    }),
  );
  return router;
}
