import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import type { TrainingSession, TrainingSessionPage, TrainingSet } from "@hooma/contracts/training";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();
const json = { "content-type": "application/json", origin: config.WEB_ORIGIN };
const base = "/api/v1/training";

const items = [
  { exercise: "PUSH_UPS", name: null, mode: "REPS", target: 15 },
  { exercise: "RUN", name: null, mode: "STOPWATCH", target: null },
  { exercise: "GLUTE_BRIDGE", name: null, mode: "REPS", target: 15 },
];
const set = { name: "Morning", items, rounds: 2, restSeconds: 45 };
const session = (over: object = {}) => ({
  idempotencyKey: randomUUID(),
  name: "Morning",
  items,
  rounds: 2,
  startedAt: new Date(Date.now() - 600_000).toISOString(),
  endedAt: new Date().toISOString(),
  results: [
    { itemIndex: 0, round: 0, value: 15 },
    { itemIndex: 1, round: 0, value: 312 },
  ],
  ...over,
});

test("the training card is private, safe to repeat and bounded", async (t) => {
  const server = createApp(config, createContainer(config)).listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const origin = `http://127.0.0.1:${address.port}`;
    async function register() {
      const username = `train_${randomUUID().slice(0, 8)}`;
      const response = await fetch(`${origin}/api/public/v1/auth/register`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          loginUsername: username,
          password: "correct horse battery staple",
          displayUsername: username,
          displayName: username,
        }),
      });
      assert.equal(response.status, 201, await response.clone().text());
      const { userId } = await db.userPresentation.findUniqueOrThrow({
        where: { username },
        select: { userId: true },
      });
      return { userId, cookie: response.headers.get("set-cookie")!.split(";")[0]! };
    }
    type Person = Awaited<ReturnType<typeof register>>;
    const call = (person: Person | null, path: string, method = "GET", body?: unknown) =>
      fetch(`${origin}${base}${path}`, {
        method,
        headers: { ...json, ...(person ? { cookie: person.cookie } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const history = async (person: Person, query = "") =>
      (await (await call(person, `/sessions${query}`)).json()) as TrainingSessionPage;

    await t.test("only the athlete can read, change or delete their training", async () => {
      const [owner, other] = await Promise.all([register(), register()]);
      assert.equal((await call(null, "/sets")).status, 401);
      const id = randomUUID();
      const saved = await call(owner, `/sets/${id}`, "PUT", set);
      assert.equal(saved.status, 200, await saved.clone().text());
      assert.equal(saved.headers.get("cache-control"), "private, no-store");
      const kept = (await (await call(owner, "/sessions", "POST", session())).json()) as {
        id: string;
      };

      assert.equal((await call(other, `/sets/${id}`, "PUT", { ...set, name: "Mine" })).status, 404);
      assert.equal((await call(other, `/sets/${id}`, "DELETE")).status, 404);
      assert.equal((await call(other, `/sessions/${kept.id}`, "DELETE")).status, 404);
      assert.deepEqual(await (await call(other, "/sets")).json(), { items: [] });
      assert.deepEqual(await history(other), { items: [], nextCursor: null });

      const mine = (await (await call(owner, "/sets")).json()) as { items: TrainingSet[] };
      assert.equal(mine.items[0]?.name, "Morning");
      assert.equal((await call(owner, `/sets/${id}`, "DELETE")).status, 204);
      assert.equal((await history(owner)).items[0]?.name, "Morning");
      assert.equal((await call(owner, `/sessions/${kept.id}`, "DELETE")).status, 204);
      assert.deepEqual((await history(owner)).items, []);
    });

    await t.test("saving one session ten times at once keeps one", async () => {
      const person = await register();
      const body = session();
      const responses = await Promise.all(
        Array.from({ length: 10 }, () => call(person, "/sessions", "POST", body)),
      );
      const ids = new Set<string>();
      for (const response of responses) {
        assert.equal(response.status, 201, await response.clone().text());
        ids.add(((await response.json()) as TrainingSession).id);
      }
      assert.equal(ids.size, 1);
      assert.equal(await db.trainingSession.count({ where: { userId: person.userId } }), 1);
    });

    await t.test(
      "a run keeps its distance and splits, and nothing about where it was",
      async () => {
        const person = await register();
        const totals = { distanceMeters: 2_140, splitSeconds: [301, 312] };
        const place = { latitude: 36.8, longitude: 10.18, segments: [[36.8, 10.18]] };
        const results = [{ itemIndex: 1, round: 0, value: 660, ...totals, ...place }];
        const response = await call(person, "/sessions", "POST", session({ results }));
        assert.equal(response.status, 201, await response.clone().text());
        const expected = [{ itemIndex: 1, round: 0, value: 660, ...totals }];
        assert.deepEqual((await history(person)).items[0]?.results, expected);
        const row = await db.trainingSession.findFirstOrThrow({ where: { userId: person.userId } });
        assert.deepEqual(row.results, expected);
      },
    );

    await t.test("a phone clock that runs ahead does not lose the training", async () => {
      const person = await register();
      const ahead = Date.now() + 3_600_000;
      const response = await call(
        person,
        "/sessions",
        "POST",
        session({
          startedAt: new Date(ahead).toISOString(),
          endedAt: new Date(ahead + 600_000).toISOString(),
        }),
      );
      assert.equal(response.status, 201, await response.clone().text());
      const { startedAt, endedAt } = (await response.json()) as TrainingSession;
      assert.ok(Date.parse(endedAt) <= Date.now());
      assert.equal(Date.parse(endedAt) - Date.parse(startedAt), 600_000);
      const backwards = session({ startedAt: new Date(Date.now() + 60_000).toISOString() });
      assert.equal((await call(person, "/sessions", "POST", backwards)).status, 400);
    });

    await t.test("the oldest of 366 sessions goes and pages do not overlap", async () => {
      const person = await register();
      const at = (minute: number) => new Date(Date.UTC(2026, 0, 1) + minute * 60_000);
      await db.trainingSession.createMany({
        data: Array.from({ length: 365 }, (_, index) => ({
          userId: person.userId,
          idempotencyKey: randomUUID(),
          name: `Day ${index}`,
          items,
          rounds: 2,
          startedAt: at(index),
          endedAt: at(index + 1),
          results: [{ itemIndex: 0, round: 0, value: 1 }],
        })),
      });
      assert.equal((await call(person, "/sessions", "POST", session())).status, 201);
      const left = { userId: person.userId };
      assert.equal(await db.trainingSession.count({ where: left }), 365);
      assert.equal(await db.trainingSession.count({ where: { ...left, name: "Day 0" } }), 0);

      const first = await history(person);
      assert.equal(first.items.length, 20);
      assert.equal(first.items[0]?.name, "Morning");
      const second = await history(person, `?cursor=${encodeURIComponent(first.nextCursor!)}`);
      assert.equal(new Set([...first.items, ...second.items].map(({ id }) => id)).size, 40);
      assert.equal((await call(person, "/sessions?cursor=nonsense")).status, 400);
    });

    await t.test("a person keeps at most 30 sets, and can still edit them", async () => {
      const person = await register();
      const ids = Array.from({ length: 29 }, () => randomUUID());
      await db.trainingSet.createMany({
        data: ids.map((id) => ({ id, userId: person.userId, ...set })),
      });
      const added = await Promise.all(
        [1, 2, 3].map(() => call(person, `/sets/${randomUUID()}`, "PUT", set)),
      );
      assert.deepEqual(added.map(({ status }) => status).sort(), [200, 409, 409]);
      const edit = await call(person, `/sets/${ids[0]}`, "PUT", { ...set, name: "Evening" });
      assert.equal(edit.status, 200);
      assert.equal(((await edit.json()) as TrainingSet).name, "Evening");
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await db.$disconnect();
  }
});
