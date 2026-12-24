import {
  whistleBoardQuerySchema,
  whistleSendSchema,
  type WhistleDraft,
} from "@hooma/contracts/whistle";
import { WhistleBoardError } from "../domain/whistle-board-error.js";
import { AppError } from "../../../http/errors/app-error.js";
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { WhistleService } from "../application/whistle.service.js";
import type { WhistleContextType } from "../application/whistle.repository.js";

const contextSchema = z.enum([
  "COMMUNITY",
  "EVENT",
  "ATHLETES",
  "TEAM",
  "RIDE",
  "RIDE_PARTICIPATION",
  "RIDE_REQUEST_RESPONSE",
  "ULTRAS",
  "GAMER_SQUAD",
]);
function draft(input: z.infer<typeof whistleSendSchema>): WhistleDraft {
  return input.hoomaG ? { hoomaG: input.hoomaG } : input.body;
}
const listQuerySchema = z.object({ cursor: z.string().min(1).optional() });

export function createWhistleRouter(
  service: WhistleService,
  resolveNotice: (
    userId: string,
    notificationId: string,
  ) => Promise<Parameters<WhistleService["resolveNotificationConversation"]>[1]>,
): Router {
  const router = Router();
  router.get(
    "/board",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      try {
        res.json(
          await service.listBoard(getAuth(req).userId, whistleBoardQuerySchema.parse(req.query)),
        );
      } catch (error) {
        if (error instanceof WhistleBoardError) throw new AppError(400, error.code, error.message);
        throw error;
      }
    }),
  );

  router.get(
    "/users/:username",
    asyncHandler(async (req, res) => {
      const query = listQuerySchema.parse(req.query);
      res.json(
        await service.listDirectUser(
          getAuth(req).userId,
          String(req.params.username),
          query.cursor,
        ),
      );
    }),
  );

  router.post(
    "/users/:username",
    asyncHandler(async (req, res) => {
      const input = whistleSendSchema.parse(req.body);
      const userId = getAuth(req).userId;
      const notice = input.notificationId
        ? await resolveNotice(userId, input.notificationId)
        : undefined;
      res
        .status(201)
        .json(
          await service.createDirectUser(userId, String(req.params.username), draft(input), notice),
        );
    }),
  );

  router.get(
    "/gamers/:profileId",
    asyncHandler(async (req, res) => {
      const query = listQuerySchema.parse(req.query);
      res.json(
        await service.listDirectGamer(
          getAuth(req).userId,
          String(req.params.profileId),
          query.cursor,
        ),
      );
    }),
  );

  router.post(
    "/gamers/:profileId",
    asyncHandler(async (req, res) => {
      const input = whistleSendSchema.parse(req.body);
      res
        .status(201)
        .json(
          await service.createDirectGamer(
            getAuth(req).userId,
            String(req.params.profileId),
            draft(input),
          ),
        );
    }),
  );

  router.get(
    "/contexts/:contextType/:contextId",
    asyncHandler(async (req, res) => {
      if (req.params.contextType === "BOARD_ACTIVITY") {
        res.setHeader("Cache-Control", "private, no-store");
        const query = listQuerySchema.parse(req.query);
        res.json(
          await service.listBoardConversation(
            getAuth(req).userId,
            String(req.params.contextId),
            query.cursor,
          ),
        );
        return;
      }
      const contextType = contextSchema.parse(req.params.contextType) as WhistleContextType;
      const query = listQuerySchema.parse(req.query);
      res.json(
        await service.list(
          getAuth(req).userId,
          contextType,
          String(req.params.contextId),
          query.cursor,
        ),
      );
    }),
  );

  router.post(
    "/contexts/:contextType/:contextId",
    asyncHandler(async (req, res) => {
      if (req.params.contextType === "BOARD_ACTIVITY") {
        res.setHeader("Cache-Control", "private, no-store");
        const input = whistleSendSchema.parse(req.body);
        res
          .status(201)
          .json(
            await service.createBoardWhistle(
              getAuth(req).userId,
              String(req.params.contextId),
              draft(input),
            ),
          );
        return;
      }
      const contextType = contextSchema.parse(req.params.contextType) as WhistleContextType;
      const input = whistleSendSchema.parse(req.body);
      const notice = input.notificationId
        ? await resolveNotice(getAuth(req).userId, input.notificationId)
        : undefined;
      res
        .status(201)
        .json(
          await service.create(
            getAuth(req).userId,
            contextType,
            String(req.params.contextId),
            draft(input),
            notice,
          ),
        );
    }),
  );

  return router;
}
