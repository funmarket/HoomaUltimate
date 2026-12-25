import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import sharp from "sharp";
import { loadApiConfig } from "@hooma/config";
import {
  ARENA_PASSPORT_PICTURE_TOPIC,
  type ArenaOwnPassport,
  type ArenaPassport,
} from "@hooma/contracts/arena-passport";
import type { ArenaAthletePage, ArenaEnrollment } from "@hooma/contracts/arena";
import { getDatabaseClient } from "@hooma/database";
import type { ObjectStorage } from "@hooma/storage";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { ArenaPassportPictures } from "../apps/api/src/modules/arena/application/arena-passport-pictures.js";
import { ArenaPassportService } from "../apps/api/src/modules/arena/application/arena-passport.service.js";
import { PrismaArenaPassportRepository } from "../apps/api/src/modules/arena/infrastructure/prisma-arena-passport.repository.js";
import { PrismaArenaChallengeIdentityReader } from "../apps/api/src/modules/identity/infrastructure/prisma-arena-challenge-identity.reader.js";
import { createArenaPassportPictureCleanupHandler } from "../apps/worker/src/arena/arena-passport-picture-cleanup.js";

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();
const objects = new Map<string, { body: Uint8Array; contentType: string }>();
const storage: ObjectStorage = {
  put: async (key, body, contentType) => {
    objects.set(key, { body, contentType });
    return { key, contentType, sizeBytes: body.byteLength };
  },
  get: async (key) => {
    const object = objects.get(key);
    if (!object) throw new Error("missing");
    return { key, ...object, sizeBytes: object.body.byteLength };
  },
  remove: async (key) => {
    objects.delete(key);
  },
};
const container = createContainer(config);
const repository = new PrismaArenaPassportRepository(db);
container.arenaPassportService = new ArenaPassportService(
  repository,
  new PrismaArenaChallengeIdentityReader(db),
  new ArenaPassportPictures(repository.prepare, storage, "staging"),
);
const server = createApp(config, container).listen(0, "127.0.0.1");
const suffix = randomUUID().slice(0, 8);
const mine = "/api/v1/arena/passport";
let base = "";
let image: Buffer;

type Athlete = { cookie: string; username: string; userId: string };

before(async () => {
  if (!server.listening) await new Promise<void>((done) => server.once("listening", done));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  base = `http://127.0.0.1:${address.port}`;
  image = await sharp({ create: { width: 90, height: 60, channels: 3, background: "#a01020" } })
    .png()
    .toBuffer();
});
after(async () => {
  await db.user.deleteMany({ where: { presentation: { username: { endsWith: suffix } } } });
  server.close();
});

function call(cookie: string | null, path: string, method = "GET", body?: unknown) {
  const picture = Buffer.isBuffer(body);
  return fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": picture ? "image/png" : "application/json",
      origin: config.WEB_ORIGIN,
      ...(cookie ? { cookie } : {}),
    },
    ...(body === undefined ? {} : { body: picture ? new Uint8Array(body) : JSON.stringify(body) }),
  });
}
async function read<T>(response: Response, status = 200): Promise<T> {
  assert.equal(response.status, status, await response.clone().text());
  return (await response.json()) as T;
}
const own = async (cookie: string) => read<ArenaOwnPassport>(await call(cookie, mine));
const write = async (cookie: string, input: unknown) =>
  read<ArenaOwnPassport>(await call(cookie, mine, "PUT", input));
const publicPath = (username: string) => `/api/public/v1/arena/athletes/${username}`;
const seen = async (username: string) =>
  read<ArenaPassport>(await call(null, publicPath(username)));
const enrol = (cookie: string, sports: readonly string[]) =>
  call(cookie, "/api/v1/arena/enrollment", "PUT", { privateConsent: true, nickname: null, sports });
const show = (cookie: string, shown: boolean) =>
  call(cookie, "/api/v1/arena/enrollment/shown", "PUT", { shown });

async function athlete(name: string, sports: readonly string[] = ["RUNNING"]): Promise<Athlete> {
  const username = `${name}_${suffix}`;
  const response = await call(null, "/api/public/v1/auth/register", "POST", {
    loginUsername: username,
    password: "correct horse battery staple",
    displayUsername: username,
    displayName: `Athlete ${name}`,
  });
  assert.equal(response.status, 201, await response.clone().text());
  const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
  if (sports.length) {
    assert.equal((await enrol(cookie, sports)).status, 200);
    assert.equal((await show(cookie, true)).status, 200);
  }
  const { userId } = await db.userPresentation.findUniqueOrThrow({ where: { username } });
  return { cookie, username, userId };
}
const born = (yearsAgo: number) => `${new Date().getUTCFullYear() - yearsAgo}-01-01`;

test("an athlete writes a Passport part by part, and everyone sees what was written", async () => {
  const { cookie, username } = await athlete("writer", ["BOXING", "RUNNING"]);
  const empty = await own(cookie);
  assert.equal(empty.fields.club, null);
  assert.equal(empty.ownPhoto, false);
  assert.deepEqual([...empty.enrollment.sports].sort(), ["BOXING", "RUNNING"]);

  await write(cookie, { club: "  Lions  ", level: "COMPETITIVE", languages: ["Arabic", "Arabic"] });
  await write(cookie, {
    city: "Tunis",
    personalBests: [
      { sport: "RUNNING", result: "5 km in 21:05" },
      { sport: "TENNIS", result: "Not one of my sports" },
    ],
  });
  const passport = await seen(username);
  assert.equal(passport.club, "Lions", "a part that was not sent stays");
  assert.equal(passport.level, "COMPETITIVE");
  assert.deepEqual(passport.languages, ["Arabic"]);
  assert.equal(passport.city, "Tunis");
  assert.deepEqual(passport.personalBests, [{ sport: "RUNNING", result: "5 km in 21:05" }]);
  await write(cookie, { club: " " });
  assert.equal((await seen(username)).club, null);

  for (const wrong of [
    { heightCm: 900 },
    { level: "WORLD" },
    { birthDate: "2999-01-01" },
    { userId: "someone" },
    { story: "x".repeat(1001) },
  ])
    assert.equal((await call(cookie, mine, "PUT", wrong)).status, 400, JSON.stringify(wrong));
});

test("only the owner writes, and only once they are in Arena", async () => {
  const { cookie } = await athlete("outside", []);
  assert.equal((await own(cookie)).enrollment.enrolled, false);
  assert.equal((await call(cookie, mine, "PUT", { club: "Lions" })).status, 409);
  assert.equal((await call(cookie, `${mine}/photo`, "POST", image)).status, 409);
  for (const [path, method] of [
    [mine, "GET"],
    [mine, "PUT"],
    [`${mine}/photo`, "POST"],
    [`${mine}/photo`, "DELETE"],
    [`${mine}/highlights`, "POST"],
    [`${mine}/highlights/x`, "DELETE"],
  ] as const)
    assert.equal((await call(null, path, method)).status, 401, `${method} ${path}`);
});

test("the birth date is never public, and age and measurements only when shown", async () => {
  const { cookie, username } = await athlete("adult");
  await write(cookie, { birthDate: born(24), heightCm: 172, weightKg: 61, city: "Tunis" });
  let passport = await seen(username);
  assert.deepEqual([passport.age, passport.heightCm, passport.weightKg], [null, null, null]);

  const saved = await write(cookie, { showAge: true, showMeasurements: true });
  assert.equal(saved.fields.birthDate, born(24), "the owner still reads it");
  const response = await call(null, publicPath(username));
  const text = await response.text();
  passport = JSON.parse(text) as ArenaPassport;
  assert.deepEqual([passport.age, passport.heightCm, passport.weightKg], [24, 172, 61]);
  assert.doesNotMatch(text, /birthDate|showAge/);
  assert.ok(!text.includes(born(24)));
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("age never restricts: an athlete under 18 shows what they switched on", async () => {
  const { cookie, username } = await athlete("child");
  await write(cookie, {
    birthDate: born(16),
    heightCm: 170,
    weightKg: 60,
    city: "Tunis",
    showAge: true,
    showMeasurements: true,
  });
  const { age, heightCm, weightKg, city } = await seen(username);
  assert.deepEqual([age !== null && age < 18, heightCm, weightKg, city], [true, 170, 60, "Tunis"]);
});

test("a hidden, banned, unknown or left athlete is not found, and neither are their pictures", async () => {
  const { cookie, username, userId } = await athlete("private");
  await write(cookie, { club: "Lions" });
  await read(await call(cookie, `${mine}/photo`, "POST", image));
  const { photoUrl } = await seen(username);
  assert.ok(photoUrl);
  const both = async () =>
    Promise.all(
      [publicPath(username), photoUrl].map(async (one) => (await call(null, one)).status),
    );
  assert.deepEqual(await both(), [200, 200]);

  await show(cookie, false);
  assert.deepEqual(await both(), [404, 404]);
  const { passport } = await own(cookie);
  assert.equal((await call(cookie, passport.photoUrl!)).status, 200, "the owner still sees it");
  assert.equal((await call(null, passport.photoUrl!)).status, 401);

  await show(cookie, true);
  assert.deepEqual(await both(), [200, 200]);
  await db.userSanction.create({
    data: {
      targetUserId: userId,
      actorUserId: userId,
      actionType: "RED_CARD_BAN",
      reason: "test",
    },
  });
  assert.deepEqual(await both(), [404, 404]);
  await db.userSanction.deleteMany({ where: { targetUserId: userId } });

  await call(cookie, "/api/v1/arena/enrollment", "DELETE");
  assert.deepEqual(await both(), [404, 404]);
  await enrol(cookie, ["RUNNING"]);
  assert.deepEqual(await both(), [404, 404], "coming back starts hidden");
  await show(cookie, true);
  assert.equal((await seen(username)).club, "Lions", "and finds the Passport again");
  assert.equal((await call(null, publicPath(`nobody_${suffix}`))).status, 404);
});

test("a replaced or removed picture is cleaned from storage, one in use never", async () => {
  const { cookie, username, userId } = await athlete("pictures");
  const clean = createArenaPassportPictureCleanupHandler(db, storage, "staging");
  const waiting = () =>
    db.outboxEvent.findMany({
      where: { topic: ARENA_PASSPORT_PICTURE_TOPIC, aggregateId: userId },
    });
  const kept = () => [...objects.keys()].filter((key) => key.includes(`/${userId}/`)).length;
  const photo = async () =>
    read<ArenaOwnPassport>(await call(cookie, `${mine}/photo`, "POST", image));

  assert.equal((await photo()).ownPhoto, true);
  const listed = await read<ArenaAthletePage>(await call(null, "/api/public/v1/arena/athletes"));
  assert.equal(
    listed.items.find((one) => one.username === username)?.photoUrl,
    (await seen(username)).photoUrl,
    "the Gladiator card shows the same photo",
  );
  const enrollment = await read<ArenaEnrollment>(await call(cookie, "/api/v1/arena/enrollment"));
  assert.equal((await call(cookie, enrollment.photoUrl!)).status, 200, "their own card too");
  assert.deepEqual(await waiting(), [], "a picture in use is not waiting to be cleaned");
  const first = (await seen(username)).photoUrl!.split("/").at(-1)!;
  await clean({
    id: first,
    topic: ARENA_PASSPORT_PICTURE_TOPIC,
    payload: { userId, mediaId: first, variant: "master" },
  });
  assert.equal(kept(), 1, "even a stray cleanup leaves it");

  await photo();
  const [old] = await waiting();
  assert.equal(old?.id, first);
  await clean(old!);
  assert.equal(kept(), 1);
  assert.equal(
    (await call(null, `${publicPath(username)}/pictures/${first}`)).status,
    404,
    "the old address is gone",
  );

  const link = "https://www.youtube.com/watch?v=abc";
  const add = (title: string, to = link) =>
    call(cookie, `${mine}/highlights?${new URLSearchParams({ title, link: to })}`, "POST", image);
  for (const wrong of [
    "http://youtube.com/x",
    "https://youtube.com.evil.tn/x",
    "javascript:alert(1)",
  ])
    assert.equal((await add("Bad", wrong)).status, 400, wrong);
  // Two phones at once: never more than four.
  const answers = await Promise.all(["1", "2", "3", "4", "5"].map((title) => add(title)));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 201, 201, 201, 409]);
  const { highlights } = await seen(username);
  assert.equal(highlights.length, 4);
  const cover = await call(null, highlights[0]!.coverUrl);
  assert.equal(cover.headers.get("content-type"), "image/webp");

  const left = await read<ArenaOwnPassport>(
    await call(cookie, `${mine}/highlights/${highlights[0]!.id}`, "DELETE"),
  );
  assert.equal(left.passport.highlights.length, 3);
  assert.equal((await call(null, highlights[0]!.coverUrl)).status, 404);
  const removed = await read<ArenaOwnPassport>(await call(cookie, `${mine}/photo`, "DELETE"));
  assert.equal(removed.ownPhoto, false);
  for (const event of await waiting()) await clean(event);
  assert.equal(kept(), 3, "the three covers still shown");

  const stranger = await athlete("stranger");
  await call(stranger.cookie, `${mine}/highlights/${highlights[1]!.id}`, "DELETE");
  assert.equal((await seen(username)).highlights.length, 3, "nobody else can remove one");
  assert.equal(
    (await call(cookie, `${mine}/photo`, "POST", Buffer.from("no picture"))).status,
    415,
  );
});

test("a notice left from the former Gamers product neither shows, counts nor breaks the inbox", async () => {
  const { cookie, userId } = await athlete("inbox");
  const notice = { recipientUserId: userId, type: "DIRECT_USER_WHISTLE" as const };
  const expiresAt = new Date(Date.now() + 60_000);
  await db.userNotification.createMany({
    data: [
      {
        ...notice,
        contextType: "GAMER_DIRECT",
        contextId: "old",
        whistleId: randomUUID(),
        expiresAt,
      },
      {
        ...notice,
        contextType: "GAMER_SQUAD",
        contextId: "old",
        whistleId: randomUUID(),
        expiresAt,
      },
    ],
  });
  const inbox = await read<{ items: unknown[]; unreadCount: number }>(
    await call(cookie, "/api/v1/notifications"),
  );
  assert.deepEqual([inbox.items, inbox.unreadCount], [[], 0]);
});
