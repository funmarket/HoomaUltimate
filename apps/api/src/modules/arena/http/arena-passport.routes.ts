import { Router, raw, type Request, type Response } from "express";
import {
  arenaHighlightCreateSchema,
  arenaPassportUpdateSchema,
} from "@hooma/contracts/arena-passport";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ArenaPassportService } from "../application/arena-passport.service.js";

const pictureBody = raw({ type: "*/*", limit: "5mb" });
const picture = (request: Request) => ({
  body: Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0),
  contentType: request.get("content-type") ?? "",
});

/** A picture nobody may keep: hiding the Passport hides it at once. */
export function sendArenaPicture(response: Response, body: Uint8Array) {
  response.set({
    "cache-control": "private, no-store",
    "cross-origin-resource-policy": "cross-origin",
    "x-content-type-options": "nosniff",
  });
  response.type("image/webp").send(Buffer.from(body));
}

/** The athlete's own Passport. */
export function createArenaPassportRouter(service: ArenaPassportService): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(
    "/",
    asyncHandler(async (request, response) => {
      response.json(await service.getMine(getAuth(request).userId));
    }),
  );
  router.put(
    "/",
    asyncHandler(async (request, response) => {
      const input = arenaPassportUpdateSchema.parse(request.body);
      response.json(await service.update(getAuth(request).userId, input));
    }),
  );
  router.get(
    "/pictures/:mediaId",
    asyncHandler(async (request, response) => {
      const { userId } = getAuth(request);
      sendArenaPicture(
        response,
        await service.getMyPicture(userId, String(request.params.mediaId)),
      );
    }),
  );
  router.post(
    "/photo",
    pictureBody,
    asyncHandler(async (request, response) => {
      response.json(await service.setPhoto(getAuth(request).userId, picture(request)));
    }),
  );
  router.delete(
    "/photo",
    asyncHandler(async (request, response) => {
      response.json(await service.setPhoto(getAuth(request).userId, null));
    }),
  );
  router.post(
    "/highlights",
    pictureBody,
    asyncHandler(async (request, response) => {
      const input = arenaHighlightCreateSchema.parse(request.query);
      response
        .status(201)
        .json(await service.addHighlight(getAuth(request).userId, input, picture(request)));
    }),
  );
  router.delete(
    "/highlights/:highlightId",
    asyncHandler(async (request, response) => {
      const { userId } = getAuth(request);
      response.json(await service.removeHighlight(userId, String(request.params.highlightId)));
    }),
  );
  return router;
}
