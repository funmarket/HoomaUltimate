import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";
import { PitchBookingError } from "../apps/api/src/modules/pitch/application/pitch-booking.error.js";
import type { PitchShareTargetService } from "../apps/api/src/modules/pitch/application/pitch-share-target.service.js";
import { registerPitchShareTargetRoutes } from "../apps/api/src/modules/pitch/http/pitch-member-share-targets.routes.js";

async function withRoutes(
  service: Partial<PitchShareTargetService>,
  run: (base: string) => Promise<void>,
) {
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = { userId: "member-1" } as never;
    next();
  });
  const router = express.Router();
  registerPitchShareTargetRoutes(router, service as PitchShareTargetService);
  app.use("/pitch", router);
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

const json = { "content-type": "application/json" };

test("board view is explicit and restricted to community targets, while Team uses the legacy read", async () => {
  const calls: unknown[] = [];
  await withRoutes(
    {
      async listGroupCards(...args) {
        calls.push(["legacy", ...args]);
        return { items: [], canPin: true };
      },
      async listBoardCards(...args) {
        calls.push(["board", ...args]);
        return { items: [] };
      },
    },
    async (base) => {
      const path = (target: string) => `${base}/pitch/share-targets/${target}/group/bookings`;
      assert.deepEqual(await (await fetch(path("team"))).json(), { items: [], canPin: true });
      for (const target of ["community", "athletes"]) {
        const board = await fetch(`${path(target)}?view=board`);
        assert.equal(board.status, 200);
        assert.equal(board.headers.get("cache-control"), "private, no-store");
        assert.deepEqual(await board.json(), { items: [] });
      }
      assert.equal((await fetch(`${path("team")}?view=board`)).status, 400);
      assert.equal((await fetch(`${path("community")}?view=other`)).status, 400);
      assert.equal((await fetch(`${path("athletes")}?view=board&view=board`)).status, 400);
      assert.deepEqual(calls, [
        ["legacy", "member-1", "TEAM", "group"],
        ["board", "member-1", "COMMUNITY", "group"],
        ["board", "member-1", "ATHLETES", "group"],
      ]);
    },
  );
});

test("pin and unpin act as the caller on the named group card and answer 204", async () => {
  const calls: unknown[] = [];
  await withRoutes(
    {
      async pinCard(...args: unknown[]) {
        calls.push(["pin", ...args]);
      },
      async unpinCard(...args: unknown[]) {
        calls.push(["unpin", ...args]);
      },
    } as never,
    async (base) => {
      const url = `${base}/pitch/share-targets/team/t1/bookings/c1/pin`;
      assert.equal((await fetch(url, { method: "PUT" })).status, 204);
      assert.equal((await fetch(url, { method: "DELETE" })).status, 204);
      assert.deepEqual(calls, [
        ["pin", "member-1", "TEAM", "t1", "c1"],
        ["unpin", "member-1", "TEAM", "t1", "c1"],
      ]);
    },
  );
});

test("a full pin list is a 409 PITCH_PIN_LIMIT and an unknown group type is rejected", async () => {
  await withRoutes(
    {
      async pinCard() {
        throw new PitchBookingError(409, "PITCH_PIN_LIMIT", "limit");
      },
    } as never,
    async (base) => {
      const full = await fetch(`${base}/pitch/share-targets/team/t1/bookings/c1/pin`, {
        method: "PUT",
      });
      assert.equal(full.status, 409);
      assert.equal(
        ((await full.json()) as { error: { code: string } }).error.code,
        "PITCH_PIN_LIMIT",
      );
      const bad = await fetch(`${base}/pitch/share-targets/planet/t1/bookings/c1/pin`, {
        method: "PUT",
      });
      assert.ok(bad.status >= 400 && bad.status < 500);
    },
  );
});

test("proposal answers validate the body; promotion returns the new calendar entry", async () => {
  const calls: unknown[] = [];
  await withRoutes(
    {
      async answerProposal(...args: unknown[]) {
        calls.push(["rsvp", ...args]);
      },
      async promoteProposal(...args: unknown[]) {
        calls.push(["promote", ...args]);
        return { entryId: "e1" };
      },
    } as never,
    async (base) => {
      const rsvp = `${base}/pitch/share-targets/athletes/a1/bookings/c1/rsvp`;
      const invalid = await fetch(rsvp, {
        method: "PUT",
        headers: json,
        body: JSON.stringify({ status: "PERHAPS" }),
      });
      assert.ok(invalid.status >= 400 && invalid.status < 500);
      const ok = await fetch(rsvp, {
        method: "PUT",
        headers: json,
        body: JSON.stringify({ status: "GOING" }),
      });
      assert.equal(ok.status, 204);
      const promoted = await fetch(`${base}/pitch/share-targets/athletes/a1/bookings/c1/calendar`, {
        method: "POST",
      });
      assert.equal(promoted.status, 201);
      assert.deepEqual(await promoted.json(), { entryId: "e1" });
      assert.deepEqual(calls, [
        ["rsvp", "member-1", "a1", "c1", "GOING"],
        ["promote", "member-1", "a1", "c1"],
      ]);
    },
  );
});

test("a direct Team bookings request still returns 403 for an outsider", async () => {
  const { PitchShareTargetService } =
    await import("../apps/api/src/modules/pitch/application/pitch-share-target.service.js");
  const service = new PitchShareTargetService({} as never, {
    isMember: async (userId, targetType, targetId) => {
      assert.deepEqual([userId, targetType, targetId], ["member-1", "TEAM", "t1"]);
      return false;
    },
    canPin: async () => false,
    canPromote: async () => false,
  });
  await withRoutes(service, async (base) => {
    const response = await fetch(`${base}/pitch/share-targets/team/t1/bookings`);
    assert.equal(response.status, 403);
    assert.equal(
      ((await response.json()) as { error: { code: string } }).error.code,
      "PITCH_SHARE_TARGET_MEMBER_REQUIRED",
    );
  });
});
