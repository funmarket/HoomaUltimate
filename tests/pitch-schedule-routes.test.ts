import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { PitchScheduleService } from "../apps/api/src/modules/pitch/application/pitch-schedule.service.js";
import { PitchScheduleError } from "../apps/api/src/modules/pitch/application/pitch-schedule.error.js";
import type { PitchResourceService } from "../apps/api/src/modules/pitch/application/pitch-resource.service.js";
import type { PitchOwnerService } from "../apps/api/src/modules/pitch/application/pitch-owner.service.js";
import type { PitchSuggestionService } from "../apps/api/src/modules/pitch/application/pitch-suggestion.service.js";
import { createPitchMemberRouter } from "../apps/api/src/modules/pitch/http/pitch.routes.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";

test("Pitch schedule and block routes pass authenticated owner scope and validate request bodies", async () => {
  const calls: Array<{ method: string; userId: string; placeId: string; resourceId: string }> = [];
  const schedules = {
    async listSchedule(userId: string, placeId: string, resourceId: string) {
      calls.push({ method: "listSchedule", userId, placeId, resourceId });
      if (placeId === "forbidden") throw new PitchScheduleError(403, "DENIED", "Denied");
      return [];
    },
    async replaceSchedule(userId: string, placeId: string, resourceId: string) {
      calls.push({ method: "replaceSchedule", userId, placeId, resourceId });
      return [];
    },
    async listBlocks(userId: string, placeId: string, resourceId: string) {
      calls.push({ method: "listBlocks", userId, placeId, resourceId });
      return [];
    },
    async createBlock(userId: string, placeId: string, resourceId: string) {
      calls.push({ method: "createBlock", userId, placeId, resourceId });
      return [];
    },
    async cancelBlock(userId: string, placeId: string, resourceId: string) {
      calls.push({ method: "cancelBlock", userId, placeId, resourceId });
      return [];
    },
  } as unknown as PitchScheduleService;
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "owner-1" } as never;
    next();
  });
  app.use(
    createPitchMemberRouter(
      {} as PitchSuggestionService,
      {} as PitchOwnerService,
      {} as PitchResourceService,
      schedules,
      {} as never,
      {} as never,
      {} as never,
    ),
  );
  app.use(
    (
      error: unknown,
      _request: express.Request,
      response: express.Response,
      next: express.NextFunction,
    ) => {
      void next;
      const statusCode =
        typeof error === "object" && error !== null && "statusCode" in error
          ? Number(error.statusCode)
          : 400;
      response
        .status(statusCode)
        .json({ error: error instanceof Error ? error.message : "unknown" });
    },
  );

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/place-1/resources/resource-1`;
    assert.equal((await fetch(`${base}/schedule`)).status, 200);
    assert.equal(
      (
        await fetch(`${base}/schedule`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify([{ weekday: "TUESDAY", startMinute: 480, endMinute: 600 }]),
        })
      ).status,
      200,
    );
    assert.equal((await fetch(`${base}/blocks`)).status, 200);
    assert.equal(
      (
        await fetch(`${base}/blocks`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            startsAt: "2030-06-01T10:00:00Z",
            endsAt: "2030-06-01T11:00:00Z",
            reason: "PHONE_RESERVATION",
          }),
        })
      ).status,
      201,
    );
    assert.equal((await fetch(`${base}/blocks/block-1`, { method: "DELETE" })).status, 200);
    assert.equal((await fetch(`${base.replace("place-1", "forbidden")}/schedule`)).status, 403);
    assert.equal(
      calls
        .slice(0, 5)
        .every(
          (call) =>
            call.userId === "owner-1" &&
            call.placeId === "place-1" &&
            call.resourceId === "resource-1",
        ),
      true,
    );
    assert.equal(calls[5]?.userId, "owner-1");
    assert.equal(calls[5]?.placeId, "forbidden");
  } finally {
    if (server.listening) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  }
});
