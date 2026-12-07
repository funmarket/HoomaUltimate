import { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { UserNotificationService } from "../application/user-notification.service.js";

export function createUserNotificationRouter(service: UserNotificationService): Router {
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
