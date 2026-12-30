import { Buffer } from "node:buffer";
import { Router } from "express";
import type { ApiConfig } from "@hooma/config";
import { loginSchema, registerSchema, telegramAccountSetupSchema } from "@hooma/contracts";
import { refereeDirectoryQuerySchema } from "@hooma/contracts/profile";
import { telegramLinkClaimSchema } from "@hooma/contracts/auth-linking";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import type { IdentityService } from "../application/identity.service.js";
import type { AvatarService } from "../application/avatar.service.js";
import { resolveAuthentication } from "./auth.middleware.js";
import { readCookie, setSessionCookie } from "./cookies.js";

export function createIdentityPublicRouter(service: IdentityService, config: ApiConfig): Router {
  const router = Router();

  router.get(
    "/session",
    asyncHandler(async (request, response) => {
      const auth = await resolveAuthentication(request, service, config);
      response.json(auth ? await service.me(auth.userId, auth.transports) : null);
    }),
  );

  router.post(
    "/register",
    asyncHandler(async (request, response) => {
      const { sessionToken } = await service.register(registerSchema.parse(request.body));
      setSessionCookie(response, config, sessionToken);
      response.status(201).json({ ok: true });
    }),
  );

  router.post(
    "/login",
    asyncHandler(async (request, response) => {
      const { sessionToken } = await service.login(loginSchema.parse(request.body));
      setSessionCookie(response, config, sessionToken);
      response.json({ ok: true });
    }),
  );

  router.post(
    "/telegram/account",
    asyncHandler(async (request, response) => {
      const authorization = request.header("authorization") ?? "";
      const [scheme, rawInitData] = authorization.split(" ", 2);
      const webUserId = await service.resolveWebSession(
        readCookie(request, config.SESSION_COOKIE_NAME),
      );
      await service.provisionTelegramAccount(
        scheme?.toLowerCase() === "tma" ? rawInitData : undefined,
        webUserId,
        telegramAccountSetupSchema.parse(request.body ?? {}).homeLocation,
      );
      response.status(201).json({ ok: true });
    }),
  );

  router.post(
    "/telegram-link/claim",
    asyncHandler(async (request, response) => {
      const authorization = request.header("authorization") ?? "";
      const [scheme, rawInitData] = authorization.split(" ", 2);
      response.json(
        await service.claimTelegramLink(
          scheme?.toLowerCase() === "tma" ? rawInitData : undefined,
          telegramLinkClaimSchema.parse(request.body),
        ),
      );
    }),
  );

  return router;
}

export function createIdentityProfilePublicRouter(
  service: IdentityService,
  avatar: AvatarService,
): Router {
  const router = Router();
  router.get(
    "/avatar/:userId/:mediaId",
    asyncHandler(async (request, response) => {
      const body = await avatar.content(
        String(request.params.userId),
        String(request.params.mediaId),
      );
      response.setHeader("cache-control", "private, no-store");
      response.setHeader("cross-origin-resource-policy", "cross-origin");
      response.setHeader("x-content-type-options", "nosniff");
      response.type("image/webp").send(Buffer.from(body));
    }),
  );
  router.get(
    "/directory/referees",
    asyncHandler(async (request, response) => {
      const { cursor } = refereeDirectoryQuerySchema.parse(request.query);
      response.setHeader("cache-control", "no-store");
      response.json(await service.refereeDirectory(cursor));
    }),
  );
  router.get(
    "/:username",
    asyncHandler(async (request, response) => {
      response.json(await service.publicProfile(String(request.params.username)));
    }),
  );
  return router;
}
