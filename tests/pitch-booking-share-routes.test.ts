import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";
import { PitchBookingError } from "../apps/api/src/modules/pitch/application/pitch-booking.error.js";
import type { PitchBookingShareService } from "../apps/api/src/modules/pitch/application/pitch-booking-share.service.js";
import {
  createPitchMemberRouter,
  createPitchSharePublicRouter,
} from "../apps/api/src/modules/pitch/http/pitch.routes.js";

async function withServer(
  build: (app: express.Express) => void,
  run: (base: string) => Promise<void>,
) {
  const app = express();
  app.use(express.json());
  build(app);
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

test("the public share preview is no-store, no-referrer and answers unknown tokens with 404", async () => {
  const shares = {
    async getSharedBooking(token: string) {
      if (token !== "good")
        throw new PitchBookingError(404, "PITCH_SHARE_NOT_FOUND", "Shared booking not found");
      return { state: "CONFIRMED" };
    },
  } as unknown as PitchBookingShareService;
  await withServer(
    (app) => app.use("/pitch", createPitchSharePublicRouter(shares)),
    async (base) => {
      const ok = await fetch(`${base}/pitch/shares/good`);
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get("cache-control"), "no-store");
      assert.equal(ok.headers.get("referrer-policy"), "no-referrer");
      const missing = await fetch(`${base}/pitch/shares/unknown`);
      assert.equal(missing.status, 404);
    },
  );
});

test("member share routes act as the authenticated booker", async () => {
  const calls: unknown[] = [];
  const shares = {
    async createShare(userId: string, bookingId: string) {
      calls.push(["create", userId, bookingId]);
      return { token: "t".repeat(43), path: `/pitch/shared/${"t".repeat(43)}` };
    },
    async revokeShare(userId: string, bookingId: string) {
      calls.push(["revoke", userId, bookingId]);
    },
    async getShareStatus() {
      return { active: true };
    },
  } as unknown as PitchBookingShareService;
  await withServer(
    (app) => {
      app.use((request, _response, next) => {
        (request as AuthenticatedRequest).auth = { userId: "member-1" } as never;
        next();
      });
      app.use(
        "/pitch",
        createPitchMemberRouter(
          {} as never,
          {} as never,
          {} as never,
          {} as never,
          {} as never,
          {} as never,
          {} as never,
          {} as never,
          shares,
        ),
      );
    },
    async (base) => {
      const created = await fetch(`${base}/pitch/bookings/b1/share`, { method: "POST" });
      assert.equal(created.status, 201);
      assert.equal(created.headers.get("cache-control"), "no-store");
      const revoked = await fetch(`${base}/pitch/bookings/b1/share`, { method: "DELETE" });
      assert.equal(revoked.status, 204);
      assert.deepEqual(await (await fetch(`${base}/pitch/bookings/b1/share`)).json(), {
        active: true,
      });
      assert.deepEqual(calls, [
        ["create", "member-1", "b1"],
        ["revoke", "member-1", "b1"],
      ]);
    },
  );
});
