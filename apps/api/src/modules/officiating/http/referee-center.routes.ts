import { Router } from "express";
import { refereeCenterQuerySchema } from "@hooma/contracts/officiating";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { PrismaRefereeCenter } from "../infrastructure/prisma-referee-center.js";

export function createRefereeCenterRouter(center: PrismaRefereeCenter): Router {
  const router = Router();
  router.get(
    "/center",
    asyncHandler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      response.json(
        await center.list(getAuth(request).userId, refereeCenterQuerySchema.parse(request.query)),
      );
    }),
  );
  return router;
}
