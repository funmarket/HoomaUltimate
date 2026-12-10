import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";
import { PitchBookingError } from "../apps/api/src/modules/pitch/application/pitch-booking.error.js";
import type { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { createPitchMemberRouter } from "../apps/api/src/modules/pitch/http/pitch.routes.js";

async function withBookings(
  bookings: Partial<Record<keyof PitchBookingService, (...args: never[]) => unknown>>,
  run: (base: string) => Promise<void>,
  shareTargets: unknown = {},
) {
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "member-1" } as never;
    next();
  });
  const unused = {} as never;
  app.use(
    "/pitch",
    createPitchMemberRouter(
      unused,
      unused,
      unused,
      unused,
      unused,
      bookings as unknown as PitchBookingService,
      unused,
      unused,
      unused,
      shareTargets as never,
    ),
  );
  app.use(errorHandler as never);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
  }
}

test("lifecycle routes act as the authenticated user and forward the reservation id", async () => {
  const calls: unknown[] = [];
  await withBookings(
    {
      confirmBooking: async (userId: string, id: string) => {
        calls.push(["confirm", userId, id]);
        return { kind: "CONFIRMED" };
      },
      cancelBooking: async (userId: string, id: string, input: unknown) => {
        calls.push(["cancel", userId, id, input]);
        return { kind: "CANCELLED" };
      },
      markNoShow: async (userId: string, id: string) => {
        calls.push(["no-show", userId, id]);
        return { kind: "NO_SHOW_RECORDED" };
      },
      withdrawNoShow: async (userId: string, id: string) => {
        calls.push(["withdraw", userId, id]);
        return { kind: "NO_SHOW_WITHDRAWN" };
      },
      getCustomerStanding: async (userId: string) => {
        calls.push(["standing", userId]);
        return { noShowWarning: null };
      },
    } as never,
    async (base) => {
      const post = (path: string, body?: unknown) =>
        fetch(`${base}/pitch/bookings/b1/${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      assert.equal((await post("confirmation")).status, 200);
      assert.equal((await post("cancellation", { reason: "CUSTOMER_UNREACHABLE" })).status, 200);
      assert.equal((await post("no-show")).status, 200);
      const withdrawn = await fetch(`${base}/pitch/bookings/b1/no-show`, { method: "DELETE" });
      assert.deepEqual(await withdrawn.json(), { kind: "NO_SHOW_WITHDRAWN" });
      assert.deepEqual(await (await fetch(`${base}/pitch/bookings/standing`)).json(), {
        noShowWarning: null,
      });
      assert.deepEqual(calls, [
        ["confirm", "member-1", "b1"],
        ["cancel", "member-1", "b1", { reason: "CUSTOMER_UNREACHABLE" }],
        ["no-show", "member-1", "b1"],
        ["withdraw", "member-1", "b1"],
        ["standing", "member-1"],
      ]);
    },
  );
});

test("lifecycle routes map not-found and not-allowed outcomes and reject a malformed cancel body", async () => {
  await withBookings(
    {
      confirmBooking: async () => {
        throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Booking not found");
      },
      withdrawNoShow: async () => {
        throw new PitchBookingError(409, "PITCH_BOOKING_NO_SHOW_NOT_ALLOWED", "Not allowed");
      },
      cancelBooking: async () => ({ kind: "CANCELLED" }),
    } as never,
    async (base) => {
      const confirm = await fetch(`${base}/pitch/bookings/b1/confirmation`, { method: "POST" });
      assert.equal(confirm.status, 404);
      const withdraw = await fetch(`${base}/pitch/bookings/b1/no-show`, { method: "DELETE" });
      assert.equal(withdraw.status, 409);
      const bad = await fetch(`${base}/pitch/bookings/b1/cancellation`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: "ok", extra: true }),
      });
      assert.ok(bad.status >= 400 && bad.status < 500);
    },
  );
});

test("group share routes act as the authenticated user and validate the group", async () => {
  const calls: unknown[] = [];
  const shareTargets = {
    shareWithGroup: async (userId: string, id: string, target: unknown) => {
      calls.push(["share", userId, id, target]);
      return { targets: [target] };
    },
    stopSharingWithGroup: async (userId: string, id: string, target: unknown) => {
      calls.push(["stop", userId, id, target]);
      return { targets: [] };
    },
    listBookingTargets: async () => ({ targets: [] }),
    listGroupCards: async (userId: string, type: string, id: string) => {
      calls.push(["cards", userId, type, id]);
      return { items: [] };
    },
  };
  await withBookings(
    {},
    async (base) => {
      const json = { "content-type": "application/json" };
      const target = { targetType: "TEAM", targetId: "team-1" };
      const shared = await fetch(`${base}/pitch/bookings/b1/share-targets`, {
        method: "POST",
        headers: json,
        body: JSON.stringify(target),
      });
      assert.equal(shared.status, 201);
      const stopped = await fetch(`${base}/pitch/bookings/b1/share-targets`, {
        method: "DELETE",
        headers: json,
        body: JSON.stringify(target),
      });
      assert.equal(stopped.status, 200);
      assert.equal((await fetch(`${base}/pitch/share-targets/team/team-1/bookings`)).status, 200);
      const bad = await fetch(`${base}/pitch/bookings/b1/share-targets`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ targetType: "PUBLIC", targetId: "x" }),
      });
      assert.ok(bad.status >= 400 && bad.status < 500);
      assert.deepEqual(calls, [
        ["share", "member-1", "b1", target],
        ["stop", "member-1", "b1", target],
        ["cards", "member-1", "TEAM", "team-1"],
      ]);
    },
    shareTargets,
  );
});
