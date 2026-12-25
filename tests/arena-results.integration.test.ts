import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { memoryStorage as storage, resultPhoto, sendReport } from "./arena-report.fixture.js";
import { settleOverdueArenaResults } from "../apps/worker/src/arena/arena-challenge-expiry.js";

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
  MEDIA_STORAGE_SCOPE: "staging",
});
const db = getDatabaseClient();
test("both athletes report with a photo, a lone report counts in time, an admin settles disputes", async () => {
  const photo = await resultPhoto();
  const server = createApp(config, createContainer(config, { objectStorage: storage })).listen(
    0,
    "127.0.0.1",
  );
  const suffix = randomUUID().slice(0, 8);
  const usernames = [`res_a_${suffix}`, `res_b_${suffix}`, `res_admin_${suffix}`];
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;
    const origin = { origin: config.WEB_ORIGIN };
    async function register(username: string) {
      const response = await fetch(`${base}/api/public/v1/auth/register`, {
        method: "POST",
        headers: { ...origin, "content-type": "application/json" },
        body: JSON.stringify({
          loginUsername: username,
          password: "correct horse battery staple",
          displayUsername: username,
          displayName: `Gladiator ${username}`,
        }),
      });
      assert.equal(response.status, 201, await response.clone().text());
      return response.headers.get("set-cookie")!.split(";")[0]!;
    }
    const [alice, bob, admin] = (await Promise.all(usernames.map(register))) as [
      string,
      string,
      string,
    ];
    const call = (cookie: string, path: string, method = "GET", body?: unknown) =>
      fetch(`${base}/api/v1${path}`, {
        method,
        headers: { ...origin, "content-type": "application/json", cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const report = (cookie: string, id: string, one: number, other: number, image = photo) =>
      sendReport(
        `${base}/api/v1/arena/challenges/${id}/results`,
        { ...origin, cookie },
        { challengerScore: one, challengedScore: other },
        image,
      );
    for (const cookie of [alice, bob])
      assert.equal(
        (
          await call(cookie, "/arena/enrollment", "PUT", {
            privateConsent: true,
            nickname: null,
            sports: ["GYM_FITNESS"],
          })
        ).status,
        200,
      );
    async function accepted() {
      const created = await call(alice, "/arena/challenges", "POST", {
        ruleSet: "PUSH_UPS_60_SECONDS_V1",
        amount: null,
        startsAt: null,
        place: null,
        username: usernames[1],
      });
      assert.equal(created.status, 201, await created.clone().text());
      const { id } = (await created.json()) as { id: string };
      assert.equal((await call(bob, `/arena/challenges/${id}/accept`, "POST", {})).status, 200);
      return id;
    }
    type Body = { status: string; resolution: string | null; resultDueAt: string | null };
    const read = async (id: string) =>
      (await (await call(alice, `/arena/challenges/${id}`)).json()) as Body;

    // A report without a photo is refused.
    const first = await accepted();
    assert.equal((await report(alice, first, 30, 20, new Uint8Array())).status, 400);

    // Matching reports confirm the result by themselves.
    assert.equal((await report(alice, first, 30, 20)).status, 200);
    const waiting = await read(first);
    assert.equal(waiting.status, "RESULT_PENDING");
    assert.ok(waiting.resultDueAt);
    assert.equal((await report(bob, first, 30, 20)).status, 200);
    const matched = await read(first);
    assert.equal(matched.status, "COMPLETED");
    assert.equal(matched.resolution, "MATCHED_REPORTS");
    assert.equal(matched.resultDueAt, null);
    assert.equal((await report(bob, first, 31, 20)).status, 409);

    // A lone report counts only once its time is over.
    const second = await accepted();
    assert.equal((await report(bob, second, 12, 18)).status, 200);
    assert.equal((await settleOverdueArenaResults(db)).settledResults, 0);
    await db.arenaChallenge.update({
      where: { id: second },
      data: { resultDueAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await settleOverdueArenaResults(db)).settledResults, 1);
    const timedOut = await read(second);
    assert.equal(timedOut.status, "COMPLETED");
    assert.equal(timedOut.resolution, "SINGLE_REPORT_TIMEOUT");

    // Reports that differ are disputed and wait for an admin.
    const third = await accepted();
    const fourth = await accepted();
    for (const id of [third, fourth]) {
      await report(alice, id, 40, 10);
      await report(bob, id, 10, 40);
      assert.equal((await read(id)).status, "DISPUTED");
    }
    assert.equal((await call(alice, "/admin/arena/disputes")).status, 403);
    const { userId: adminId } = await db.webCredential.findFirstOrThrow({
      where: { loginUsername: usernames[2] },
    });
    await db.platformRoleAssignment.create({ data: { userId: adminId, role: "PLATFORM_ADMIN" } });
    type Dispute = { challengeId: string; reports: { revision: number; hasPhoto: boolean }[] };
    const queue = (await (await call(admin, "/admin/arena/disputes")).json()) as {
      items: Dispute[];
    };
    const mine = queue.items.find((item) => item.challengeId === third);
    assert.deepEqual(
      mine?.reports.map(({ revision, hasPhoto }) => [revision, hasPhoto]),
      [
        [1, true],
        [2, true],
      ],
    );
    const proof = await call(admin, `/admin/arena/disputes/${third}/reports/2/photo`);
    assert.equal(proof.headers.get("content-type"), "image/webp");
    assert.ok((await proof.arrayBuffer()).byteLength > 0);
    assert.equal((await call(bob, `/admin/arena/disputes/${third}/reports/2/photo`)).status, 403);

    const settle = (id: string, body: unknown) =>
      call(admin, `/admin/arena/disputes/${id}/resolve`, "POST", body);
    assert.equal(
      (await settle(third, { decision: "ACCEPT_REPORT", revision: 2, moderatorNotes: "Photo" }))
        .status,
      200,
    );
    assert.equal((await read(third)).status, "COMPLETED");
    assert.equal((await read(third)).resolution, "ADMIN_ACCEPTED_REPORT");
    assert.equal((await settle(third, { decision: "VOID", moderatorNotes: "x" })).status, 409);
    assert.equal((await settle(fourth, { decision: "VOID", moderatorNotes: "x" })).status, 200);
    assert.equal((await read(fourth)).status, "CANCELLED");
    assert.equal((await read(fourth)).resolution, "ADMIN_VOID");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
