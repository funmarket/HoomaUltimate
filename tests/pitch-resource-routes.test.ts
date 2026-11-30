import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { PitchResourceService } from "../apps/api/src/modules/pitch/application/pitch-resource.service.js";
import type { PitchOwnerService } from "../apps/api/src/modules/pitch/application/pitch-owner.service.js";
import type { PitchSuggestionService } from "../apps/api/src/modules/pitch/application/pitch-suggestion.service.js";
import { PitchResourceError } from "../apps/api/src/modules/pitch/application/pitch-resource.error.js";
import { createPitchMemberRouter } from "../apps/api/src/modules/pitch/http/pitch.routes.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";

test("Pitch resource routes validate input and use the authenticated owner", async () => {
  const calls: Array<{ method: string; userId: string; placeId: string; resourceId?: string }> = [];
  const resource = {
    id: "resource-1",
    name: "North Field",
    format: "FIVE_V_FIVE",
    surfaceType: "ARTIFICIAL_TURF",
    environment: "OUTDOOR",
    floodlit: false,
    slotDurationMinutes: 60,
    sortOrder: 0,
    archivedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const resources = {
    async listResources(userId: string, placeId: string) {
      calls.push({ method: "list", userId, placeId });
      if (placeId === "forbidden") {
        throw new PitchResourceError(403, "PITCH_MANAGEMENT_ACCESS_DENIED", "Forbidden");
      }
      return [resource];
    },
    async createResource(userId: string, placeId: string) {
      calls.push({ method: "create", userId, placeId });
      return resource;
    },
    async updateResource(userId: string, placeId: string, resourceId: string) {
      calls.push({ method: "update", userId, placeId, resourceId });
      return resource;
    },
    async archiveResource(userId: string, placeId: string, resourceId: string) {
      calls.push({ method: "archive", userId, placeId, resourceId });
      return resource;
    },
  } as unknown as PitchResourceService;
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "verified-owner" } as never;
    next();
  });
  app.use(
    createPitchMemberRouter(
      {} as PitchSuggestionService,
      {} as PitchOwnerService,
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
    const base = `http://127.0.0.1:${address.port}/place-1/resources`;
    const list = await fetch(base);
    assert.equal(list.status, 200);
    assert.deepEqual(await list.json(), [resource]);

    const create = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "North Field",
        format: "FIVE_V_FIVE",
        surfaceType: "ARTIFICIAL_TURF",
        environment: "OUTDOOR",
      }),
    });
    assert.equal(create.status, 201);
    assert.equal((await create.json()).id, resource.id);

    const update = await fetch(`${base}/${resource.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ floodlit: true }),
    });
    assert.equal(update.status, 200);

    const archive = await fetch(`${base}/${resource.id}`, { method: "DELETE" });
    assert.equal(archive.status, 200);
    assert.deepEqual(
      calls.map(({ method, userId, placeId, resourceId }) => ({
        method,
        userId,
        placeId,
        resourceId,
      })),
      [
        { method: "list", userId: "verified-owner", placeId: "place-1", resourceId: undefined },
        { method: "create", userId: "verified-owner", placeId: "place-1", resourceId: undefined },
        { method: "update", userId: "verified-owner", placeId: "place-1", resourceId: resource.id },
        {
          method: "archive",
          userId: "verified-owner",
          placeId: "place-1",
          resourceId: resource.id,
        },
      ],
    );

    const invalid = await fetch(base, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Invalid" }),
    });
    assert.equal(invalid.status, 400);

    const forbidden = await fetch(`http://127.0.0.1:${address.port}/forbidden/resources`);
    assert.equal(forbidden.status, 403);
  } finally {
    if (server.listening) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  }
});
