import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PlatformAdminAuthorizer } from "../../platform-admin/application/platform-admin.authorizer.js";
import { UserNotificationError } from "../domain/user-notification-error.js";
import type { PrismaNotificationDeliveryRepository } from "../infrastructure/prisma-notification-delivery.repository.js";

const eventIdSchema = z.string().min(1).max(128);

export function createNotificationDeliveryRouter(
  authorizer: Pick<PlatformAdminAuthorizer, "requirePlatformAdmin">,
  delivery: Pick<PrismaNotificationDeliveryRepository, "failures" | "status" | "replay">,
): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/failures",
    asyncHandler(async (request, response) => {
      await authorizer.requirePlatformAdmin(getAuth(request).userId);
      response.json({ items: await delivery.failures() });
    }),
  );
  router.get(
    "/status",
    asyncHandler(async (request, response) => {
      await authorizer.requirePlatformAdmin(getAuth(request).userId);
      response.json(await delivery.status());
    }),
  );
  router.post(
    "/:eventId/replay",
    asyncHandler(async (request, response) => {
      const actor = getAuth(request).userId;
      await authorizer.requirePlatformAdmin(actor);
      if (!(await delivery.replay(eventIdSchema.parse(request.params.eventId), actor)))
        throw new UserNotificationError(
          "USER_NOTIFICATION_NOT_FOUND",
          "Notification delivery unavailable",
        );
      response.status(202).json({ ok: true });
    }),
  );
  return router;
}
