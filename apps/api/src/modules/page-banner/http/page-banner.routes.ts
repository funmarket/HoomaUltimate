import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import {
  pageBannerLanguageModeSchema,
  pageBannerPlacementToggleSchema,
  pageBannerReorderSchema,
  pageBannerSetPublishSchema,
  pageBannerSlideDeleteSchema,
} from "@hooma/contracts/page-banner";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import { parsePageBannerMetadata } from "../application/page-banner.service.js";
import type { PageBannerService } from "../application/page-banner.service.js";

export function createPageBannerAdminRouter(service: PageBannerService): Router {
  const router = Router();
  router.get(
    "/banners",
    asyncHandler(async (request, response) =>
      response.json(await service.adminList(getAuth(request).userId)),
    ),
  );
  router.get(
    "/banners/:placementId",
    asyncHandler(async (request, response) =>
      response.json(
        await service.adminGet(getAuth(request).userId, String(request.params.placementId)),
      ),
    ),
  );
  router.patch(
    "/banners/:placementId",
    asyncHandler(async (request, response) =>
      response.json(
        await service.setEnabled(
          getAuth(request).userId,
          String(request.params.placementId),
          pageBannerPlacementToggleSchema.parse(request.body).enabled,
        ),
      ),
    ),
  );
  router.post(
    "/banners/:placementId/slides/upload",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      const query = request.query;
      const metadata = parsePageBannerMetadata({
        enabled: query.enabled === undefined ? undefined : String(query.enabled) === "true",
        isDecorative: query.isDecorative === "true",
        altText: query.altText === undefined ? null : String(query.altText),
        destination: query.destinationUrl
          ? {
              kind: query.destinationKind === "INTERNAL" ? "INTERNAL" : "EXTERNAL",
              url: String(query.destinationUrl),
            }
          : null,
      });
      response.status(201).json(
        await service.upload(getAuth(request).userId, String(request.params.placementId), {
          contentType: request.get("content-type") ?? "",
          body,
          metadata,
          locale: query.locale === undefined ? undefined : String(query.locale),
        }),
      );
    }),
  );
  router.post(
    "/banners/:placementId/slides/:slideId/upload",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      const query = request.query;
      const metadata = parsePageBannerMetadata({
        enabled: query.enabled === undefined ? undefined : String(query.enabled) === "true",
        isDecorative: query.isDecorative === "true",
        altText: query.altText === undefined ? null : String(query.altText),
        destination: query.destinationUrl
          ? {
              kind: query.destinationKind === "INTERNAL" ? "INTERNAL" : "EXTERNAL",
              url: String(query.destinationUrl),
            }
          : null,
      });
      response.json(
        await service.upload(
          getAuth(request).userId,
          String(request.params.placementId),
          { contentType: request.get("content-type") ?? "", body, metadata },
          String(request.params.slideId),
        ),
      );
    }),
  );
  router.patch(
    "/banners/:placementId/slides/:slideId",
    asyncHandler(async (request, response) =>
      response.json(
        await service.updateSlide(
          getAuth(request).userId,
          String(request.params.placementId),
          String(request.params.slideId),
          request.body,
        ),
      ),
    ),
  );
  router.post(
    "/banners/:placementId/slides/reorder",
    asyncHandler(async (request, response) => {
      const input = pageBannerReorderSchema.parse(request.body);
      response.json(
        await service.reorder(
          getAuth(request).userId,
          String(request.params.placementId),
          input.slideIds,
          input.locale,
        ),
      );
    }),
  );
  router.post(
    "/banners/:placementId/sets/publish",
    asyncHandler(async (request, response) => {
      const input = pageBannerSetPublishSchema.parse(request.body);
      response.json(
        await service.publishSet(
          getAuth(request).userId,
          String(request.params.placementId),
          input.locale,
          input.published,
        ),
      );
    }),
  );
  router.patch(
    "/banners/:placementId/language-banners",
    asyncHandler(async (request, response) =>
      response.json(
        await service.setLanguageBanners(
          getAuth(request).userId,
          String(request.params.placementId),
          pageBannerLanguageModeSchema.parse(request.body).languageBanners,
        ),
      ),
    ),
  );
  // Private preview bytes stream through the authenticated Admin API; no storage URL is exposed.
  router.get(
    "/banners/:placementId/preview/:mediaId/:filename",
    asyncHandler(async (request, response) => {
      const artwork = await service.adminPreviewArtwork(
        getAuth(request).userId,
        String(request.params.placementId),
        String(request.params.mediaId),
        String(request.params.filename),
      );
      response.setHeader("Cache-Control", "private, no-store");
      response.setHeader("Content-Type", artwork.contentType);
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.send(Buffer.from(artwork.body));
    }),
  );
  router.delete(
    "/banners/:placementId/slides/:slideId",
    asyncHandler(async (request, response) =>
      response.json(
        await service.deleteSlide(
          getAuth(request).userId,
          String(request.params.placementId),
          String(request.params.slideId),
          pageBannerSlideDeleteSchema.parse(request.body),
        ),
      ),
    ),
  );
  return router;
}

export function createPageBannerPublicRouter(service: PageBannerService): Router {
  const router = Router();
  // Metadata and errors never acquire the image response's immutable policy.
  router.use("/banners", (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get(
    "/banners/:placementId/artwork/:mediaId/:filename",
    asyncHandler(async (request, response) => {
      const artwork = await service.publicArtwork(
        String(request.params.placementId),
        String(request.params.mediaId),
        String(request.params.filename),
      );
      const body = Buffer.from(artwork.body);
      response.setHeader("Content-Type", artwork.contentType);
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      const etag = `"${createHash("sha256").update(body).digest("hex")}"`;
      response.setHeader("ETag", etag);
      response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      const condition = request.get("if-none-match");
      if (
        condition
          ?.split(",")
          .some((tag) => tag.trim() === "*" || tag.trim().replace(/^W\//, "") === etag)
      ) {
        response.status(304).end();
        return;
      }
      response.send(body);
    }),
  );
  router.get(
    "/banners/:placementId",
    asyncHandler(async (request, response) =>
      response
        .vary("X-Hooma-PageBanner-Delivery")
        .json(
          await service.publicRead(
            String(request.params.placementId),
            request.get("X-Hooma-PageBanner-Delivery") === "immutable" ? "IMMUTABLE" : "SIGNED",
            request.query.locale,
          ),
        ),
    ),
  );
  return router;
}
