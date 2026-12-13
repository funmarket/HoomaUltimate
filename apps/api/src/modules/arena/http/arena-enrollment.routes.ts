import { Router } from "express";
import { arenaEnrollmentUpdateSchema } from "@hooma/contracts/arena";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { ArenaEnrollmentService } from "../application/arena-enrollment.service.js";

export function createArenaEnrollmentRouter(service: ArenaEnrollmentService): Router {
  const router = Router();

  router.use("/enrollment", (_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    next();
  });

  router.get(
    "/enrollment",
    asyncHandler(async (request, response) =>
      response.json(await service.getMine(getAuth(request).userId)),
    ),
  );
  router.put(
    "/enrollment",
    asyncHandler(async (request, response) =>
      response.json(
        await service.saveMine(
          getAuth(request).userId,
          arenaEnrollmentUpdateSchema.parse(request.body),
        ),
      ),
    ),
  );
  router.delete(
    "/enrollment",
    asyncHandler(async (request, response) =>
      response.json(await service.withdrawMine(getAuth(request).userId)),
    ),
  );

  return router;
}
