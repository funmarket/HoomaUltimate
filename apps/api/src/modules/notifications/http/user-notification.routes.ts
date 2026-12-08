import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { UserNotificationService } from "../application/user-notification.service.js";

import type { WhistleService } from "../../whistle/application/whistle.service.js";
import { UserNotificationError } from "../domain/user-notification-error.js";

export function createUserNotificationRouter(
  service: UserNotificationService,
  whistle: Pick<WhistleService, "resolveNotificationConversation">,
): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      response.json(await service.listForRecipient(getAuth(request).userId));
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
  router.post(
    "/:notificationId/read",
    asyncHandler(async (request, response) => {
      response.json(
        await service.markRead(getAuth(request).userId, String(request.params.notificationId)),
      );
    }),
  );
  return router;
}
