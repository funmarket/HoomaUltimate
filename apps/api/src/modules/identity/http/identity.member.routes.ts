import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import type { ApiConfig } from "@hooma/config";
import { profilePresentationUpdateSchema } from "@hooma/contracts";
import { webCredentialAttachSchema } from "@hooma/contracts/auth-linking";
import { interfaceLanguageUpdateSchema } from "@hooma/contracts/interface-language";
import { profileUpdateSchema } from "@hooma/contracts/profile";
import { AppError } from "../../../http/errors/app-error.js";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { PasswordRecoveryService } from "../application/password-recovery.service.js";
import type { IdentityService } from "../application/identity.service.js";
import type { AvatarService } from "../application/avatar.service.js";
import { getAuth } from "./auth-request.js";
import { clearSessionCookie, readCookie } from "./cookies.js";

export function createIdentityMemberRouter(
  service: IdentityService,
  config: ApiConfig,
  passwordRecoveryService: PasswordRecoveryService,
  avatarService: AvatarService,
): Router {
  const router = Router();

  router.post(
    "/me/avatar/upload",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      response
        .status(201)
        .json(
          await avatarService.upload(
            getAuth(request).userId,
            body,
            request.get("content-type") ?? "",
          ),
        );
    }),
  );

  router.get(
    "/me",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response.json(await service.me(auth.userId, auth.transports));
    }),
  );

  router.post(
    "/me/active-day",
    asyncHandler(async (request, response) => {
      await service.recordActiveDay(getAuth(request).userId);
      response.status(204).end();
    }),
  );

  router.put(
    "/me/interface-language",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.updateInterfaceLanguage(
            auth.userId,
            interfaceLanguageUpdateSchema.parse(request.body),
          ),
        );
    }),
  );

  router.get(
    "/me/login-methods",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response.json(await service.loginMethods(auth.userId));
    }),
  );

  router.post(
    "/auth/web-credential",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response
        .status(201)
        .json(
          await service.addWebCredential(
            auth.userId,
            webCredentialAttachSchema.parse(request.body),
          ),
        );
    }),
  );

  router.post(
    "/auth/password-recovery/notifications/:notificationId/code",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      if (!auth.transports.includes("telegram")) {
        throw new AppError(
          403,
          "PASSWORD_RECOVERY_TELEGRAM_REQUIRED",
          "Open this recovery notification inside Telegram",
        );
      }
      response.json(
        await passwordRecoveryService.issueCodeFromNotification(
          auth.userId,
          String(request.params.notificationId),
        ),
      );
    }),
  );

  router.post(
    "/auth/telegram-link/code",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response.json(await service.createTelegramLinkCode(auth.userId, auth.transports));
    }),
  );

  router.get(
    "/me/profile",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response.json(await service.profile(auth.userId));
    }),
  );

  router.get(
    "/me/profile/visibility",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(await service.profileVisibility(getAuth(request).userId));
    }),
  );

  router.patch(
    "/me/profile/visibility",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(await service.updateProfileVisibility(getAuth(request).userId, request.body));
    }),
  );

  router.post(
    "/me/profile/identities/athlete",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response.json(await service.enableProfileIdentity(auth.userId, "ATHLETE"));
    }),
  );

  router.post(
    "/me/profile/identities/referee",
    asyncHandler(async (request, response) => {
      response.json(await service.enableProfileIdentity(getAuth(request).userId, "REFEREE"));
    }),
  );

  router.patch(
    "/me/profile",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response.json(
        await service.updateProfile(auth.userId, profileUpdateSchema.parse(request.body)),
      );
    }),
  );

  router.patch(
    "/me/presentation",
    asyncHandler(async (request, response) => {
      const auth = getAuth(request);
      response.json(
        await service.updatePresentation(
          auth.userId,
          auth.transports,
          profilePresentationUpdateSchema.parse(request.body),
        ),
      );
    }),
  );

  router.post(
    "/auth/logout",
    asyncHandler(async (request, response) => {
      await service.logout(readCookie(request, config.SESSION_COOKIE_NAME));
      clearSessionCookie(response, config);
      response.json({ ok: true });
    }),
  );

  return router;
}
