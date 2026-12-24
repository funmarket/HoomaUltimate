import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { createPitchMemberRouter } from "../apps/api/src/modules/pitch/http/pitch.routes.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";
import type { PitchSuggestionService } from "../apps/api/src/modules/pitch/application/pitch-suggestion.service.js";
import type { PitchOwnerService } from "../apps/api/src/modules/pitch/application/pitch-owner.service.js";
import type { PitchResourceService } from "../apps/api/src/modules/pitch/application/pitch-resource.service.js";
import type { PitchScheduleService } from "../apps/api/src/modules/pitch/application/pitch-schedule.service.js";
import type { PitchCalendarService } from "../apps/api/src/modules/pitch/application/pitch-calendar.service.js";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";

test("member booking route uses authenticated identity and accepts quote comparisons, not client prices", async () => {
  const calls: unknown[] = [];
  const bookings = {
    async createBooking(userId: string, placeId: string, resourceId: string, input: unknown) {
      calls.push([userId, placeId, resourceId, input]);
      return { kind: "CREATED", booking: { id: "booking-1", status: "ACTIVE" } };
    },
  } as unknown as PitchBookingService;
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "member-1" } as never;
    next();
  });
  app.use(
    createPitchMemberRouter(
      {} as PitchSuggestionService,
      {} as PitchOwnerService,
      {} as PitchResourceService,
      {} as PitchScheduleService,
      {} as never,
      bookings,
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
      const status =
        typeof error === "object" && error !== null && "statusCode" in error
          ? Number(error.statusCode)
          : 400;
      response
        .status(status)
        .json({ error: error instanceof Error ? error.message : "bad request" });
    },
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/place-1/resources/field-1/bookings`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        startsAt: "2030-03-04T09:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "60e14e64-6aee-4820-b42b-1ff13d61053a",
        callbackPhone: "+21620123456",
        amountMinor: 1,
        currency: "USD",
      }),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(calls, []);
    const success = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        startsAt: "2030-03-04T09:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "60e14e64-6aee-4820-b42b-1ff13d61053a",
        callbackPhone: "+21620123456",
        expectedAmountMinor: 1000,
        expectedCurrency: "TND",
      }),
    });
    assert.equal(success.status, 201);
    assert.deepEqual(calls, [
      [
        "member-1",
        "place-1",
        "field-1",
        {
          startsAt: "2030-03-04T09:00:00.000Z",
          durationMinutes: 60,
          idempotencyKey: "60e14e64-6aee-4820-b42b-1ff13d61053a",
          callbackPhone: "+21620123456",
          expectedAmountMinor: 1000,
          expectedCurrency: "TND",
        },
      ],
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

test("paid booking requests accept only Cash or payment by phone", async () => {
  const calls: unknown[] = [];
  const bookings = {
    async createBooking(userId: string, placeId: string, resourceId: string, input: unknown) {
      calls.push([userId, placeId, resourceId, input]);
      return { kind: "CREATED", booking: { id: "booking-2", status: "ACTIVE" } };
    },
  } as unknown as PitchBookingService;
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "member-1" } as never;
    next();
  });
  app.use(
    createPitchMemberRouter(
      {} as PitchSuggestionService,
      {} as PitchOwnerService,
      {} as PitchResourceService,
      {} as PitchScheduleService,
      {} as never,
      bookings,
      {} as never,
    ),
  );
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/place-1/resources/field-1/bookings`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        startsAt: "2030-03-04T09:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "60e14e64-6aee-4820-b42b-1ff13d61053a",
        callbackPhone: "+21620123456",
        paymentMethod: "PAY_BY_PHONE",
      }),
    });
    assert.equal(response.status, 201);
    assert.deepEqual(calls, [
      [
        "member-1",
        "place-1",
        "field-1",
        {
          startsAt: "2030-03-04T09:00:00.000Z",
          durationMinutes: 60,
          idempotencyKey: "60e14e64-6aee-4820-b42b-1ff13d61053a",
          callbackPhone: "+21620123456",
          paymentMethod: "PAY_BY_PHONE",
        },
      ],
    ]);
    const invalid = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        startsAt: "2030-03-04T09:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "60e14e64-6aee-4820-b42b-1ff13d61053a",
        callbackPhone: "+21620123456",
        paymentMethod: "CARD",
      }),
    });
    assert.equal(invalid.status, 400);
    assert.equal(calls.length, 1);
    const selfConfirmed = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        startsAt: "2030-03-04T09:00:00.000Z",
        durationMinutes: 60,
        idempotencyKey: "60e14e64-6aee-4820-b42b-1ff13d61053a",
        callbackPhone: "+21620123456",
        paymentMethod: "CASH",
        paymentStatus: "PAID",
      }),
    });
    assert.equal(selfConfirmed.status, 400);
    assert.equal(calls.length, 1);
  } finally {
    if (server.listening) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  }
});

test("booking read routes pass the authenticated reader and bounded cursor filters", async () => {
  const calls: unknown[] = [];
  const bookings = {
    async listMyBookings(userId: string, query: unknown) {
      calls.push(["mine", userId, query]);
      return { items: [], nextCursor: null };
    },
    async listPlaceBookings(userId: string, placeId: string, query: unknown) {
      calls.push(["place", userId, placeId, query]);
      return { items: [], nextCursor: null };
    },
    async getBookingForViewer(userId: string, bookingId: string) {
      calls.push(["detail", userId, bookingId]);
      return { id: bookingId, viewerRole: "CUSTOMER" };
    },
    async confirmPaymentReceipt(userId: string, bookingId: string) {
      calls.push(["confirm-payment", userId, bookingId]);
      return { kind: "CONFIRMED" };
    },
  } as unknown as PitchBookingService;
  const app = express();
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "member-1" } as never;
    next();
  });
  app.use(
    createPitchMemberRouter(
      {} as PitchSuggestionService,
      {} as PitchOwnerService,
      {} as PitchResourceService,
      {} as PitchScheduleService,
      {} as never,
      bookings,
      {} as never,
    ),
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    assert.equal((await fetch(`${base}/bookings/mine?limit=1`)).status, 200);
    assert.equal((await fetch(`${base}/places/place-1/bookings?cursor=cursor-1`)).status, 200);
    assert.equal((await fetch(`${base}/bookings/booking-1`)).status, 200);
    assert.equal(
      (await fetch(`${base}/bookings/booking-1/payment-confirmation`, { method: "POST" })).status,
      200,
    );
    assert.deepEqual(calls, [
      ["mine", "member-1", { limit: 1 }],
      ["place", "member-1", "place-1", { cursor: "cursor-1", limit: 20 }],
      ["detail", "member-1", "booking-1"],
      ["confirm-payment", "member-1", "booking-1"],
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

test("Pitch owner calendar routes use authenticated identity and validate venue date queries", async () => {
  const calls: unknown[] = [];
  const calendar = {
    async getMonth(userId: string, placeId: string, resourceId: string, query: unknown) {
      calls.push(["month", userId, placeId, resourceId, query]);
      return { month: "2026-11", days: [] };
    },
    async getDay(userId: string, placeId: string, resourceId: string, query: unknown) {
      calls.push(["day", userId, placeId, resourceId, query]);
      return { date: "2026-11-30", slots: [] };
    },
  } as unknown as PitchCalendarService;
  const app = express();
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "owner-1" } as never;
    next();
  });
  app.use(
    createPitchMemberRouter(
      {} as PitchSuggestionService,
      {} as PitchOwnerService,
      {} as PitchResourceService,
      {} as PitchScheduleService,
      {} as never,
      {} as never,
      calendar,
    ),
  );
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    assert.equal(
      (await fetch(`${base}/places/place-1/resources/field-1/calendar/month?month=2026-11`)).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/places/place-1/resources/field-1/calendar/day?date=2026-02-30`)).status,
      400,
    );
    assert.deepEqual(calls, [["month", "owner-1", "place-1", "field-1", { month: "2026-11" }]]);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
