import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { PitchRateService } from "../apps/api/src/modules/pitch/application/pitch-rate.service.js";
import { PitchRateError } from "../apps/api/src/modules/pitch/application/pitch-rate.error.js";
import type { PitchResourcePricingUpdateInput } from "@hooma/contracts/pitch";
import type { PitchOwnerService } from "../apps/api/src/modules/pitch/application/pitch-owner.service.js";
import type { PitchResourceService } from "../apps/api/src/modules/pitch/application/pitch-resource.service.js";
import type { PitchScheduleService } from "../apps/api/src/modules/pitch/application/pitch-schedule.service.js";
import type { PitchSuggestionService } from "../apps/api/src/modules/pitch/application/pitch-suggestion.service.js";
import { createPitchMemberRouter } from "../apps/api/src/modules/pitch/http/pitch.routes.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";

test("Pitch resource pricing routes enforce contracts and use the authenticated owner scope", async () => {
  const calls: Array<{
    method: string;
    userId: string;
    placeId: string;
    resourceId: string;
    input?: PitchResourcePricingUpdateInput;
  }> = [];
  const rates = {
    async getPricing(userId: string, placeId: string, resourceId: string) {
      calls.push({ method: "get", userId, placeId, resourceId });
      if (resourceId === "missing") {
        throw new PitchRateError(404, "PITCH_RESOURCE_NOT_FOUND", "Pitch resource not found");
      }
      return { baseRateMinor: 1200, currency: "EUR", rules: [] };
    },
    async updatePricing(
      userId: string,
      placeId: string,
      resourceId: string,
      input: PitchResourcePricingUpdateInput,
    ) {
      calls.push({ method: "update", userId, placeId, resourceId, input });
      return { ...input, rules: [] };
    },
  } as unknown as PitchRateService;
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
      {} as PitchResourceService,
      {} as PitchScheduleService,
      rates,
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
    const base = `http://127.0.0.1:${address.port}/place-1/resources/field-1/rates`;
    assert.equal((await fetch(base)).status, 200);
    assert.equal(
      (
        await fetch(base, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            baseRateMinor: 1500,
            currency: "EUR",
            slotDurationMinutes: 90,
            expectedRevision: "a".repeat(64),
            rules: [{ weekday: "SATURDAY", startMinute: 600, endMinute: 720, priceMinor: 1800 }],
          }),
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(base, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ baseRateMinor: null, currency: "EUR", rules: [] }),
        })
      ).status,
      400,
    );
    assert.equal((await fetch(base.replace("field-1", "missing"))).status, 404);
    assert.deepEqual(
      calls.map(({ method, userId, placeId, resourceId }) => ({
        method,
        userId,
        placeId,
        resourceId,
      })),
      [
        { method: "get", userId: "verified-owner", placeId: "place-1", resourceId: "field-1" },
        { method: "update", userId: "verified-owner", placeId: "place-1", resourceId: "field-1" },
        { method: "get", userId: "verified-owner", placeId: "place-1", resourceId: "missing" },
      ],
    );
    assert.equal(calls[1]?.input?.slotDurationMinutes, 90);
    assert.equal(calls[1]?.input?.expectedRevision, "a".repeat(64));
    assert.deepEqual(calls[1]?.input?.rules, [
      { weekday: "SATURDAY", startMinute: 600, endMinute: 720, priceMinor: 1800 },
    ]);
  } finally {
    server.close();
  }
});
