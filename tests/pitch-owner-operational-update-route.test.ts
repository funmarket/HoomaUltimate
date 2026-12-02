import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { PitchOwnerService } from "../apps/api/src/modules/pitch/application/pitch-owner.service.js";
import type { PitchSuggestionService } from "../apps/api/src/modules/pitch/application/pitch-suggestion.service.js";
import type { PitchResourceService } from "../apps/api/src/modules/pitch/application/pitch-resource.service.js";
import { createPitchMemberRouter } from "../apps/api/src/modules/pitch/http/pitch.routes.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";

test("Pitch operational profile route validates and delegates the authenticated owner update", async () => {
  const calls: Array<{ userId: string; placeId: string; input: unknown }> = [];
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "owner-user" } as never;
    next();
  });
  const suggestions = { suggest: async () => ({}) } as unknown as PitchSuggestionService;
  const owner = {
    async getManagementState() {
      return {};
    },
    async submitRevision() {
      return {};
    },
    async updateApprovedProfile(userId: string, placeId: string, input: unknown) {
      calls.push({ userId, placeId, input });
      return {
        id: "pitch-capability",
        summary: "Owner-managed pitch profile.",
        hourlyRateMinor: 72_500,
        currency: "EUR",
        approvedAt: null,
      };
    },
  } as unknown as PitchOwnerService;
  const resources = {} as PitchResourceService;
  app.use(
    createPitchMemberRouter(
      suggestions,
      owner,
      resources,
      {} as never,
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
      _next: express.NextFunction,
    ) => {
      void _next;
      response.status(400).json({ error: error instanceof Error ? error.message : "unknown" });
    },
  );

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const response = await fetch(`http://127.0.0.1:${address.port}/place-1/manage`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        summary: "Owner-managed pitch profile.",
        hourlyRateMinor: 72_500,
        currency: "EUR",
      }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      id: "pitch-capability",
      summary: "Owner-managed pitch profile.",
      hourlyRateMinor: 72_500,
      currency: "EUR",
      approvedAt: null,
    });
    assert.deepEqual(calls, [
      {
        userId: "owner-user",
        placeId: "place-1",
        input: {
          summary: "Owner-managed pitch profile.",
          hourlyRateMinor: 72_500,
          currency: "EUR",
        },
      },
    ]);
  } finally {
    if (server.listening) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  }
});
