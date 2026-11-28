import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import type { ObjectStorage } from "@hooma/storage";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { AvatarService } from "../apps/api/src/modules/identity/application/avatar.service.js";
import { PrismaAvatarRepository } from "../apps/api/src/modules/identity/infrastructure/prisma-avatar.repository.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for avatar HTTP integration tests");
const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "avatar-test-token",
});
const db = getDatabaseClient();

test("authenticated avatar upload serves optimized bytes through the public profile route", async () => {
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
  container.avatarService = new AvatarService(new PrismaAvatarRepository(db), storage, "staging");
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("missing test address");
  const base = `http://127.0.0.1:${address.port}`;
  let userId: string | null = null;
  try {
    const username = `avatar${randomUUID().replaceAll("-", "")}`;
    const registration = await fetch(`${base}/api/public/v1/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({
        loginUsername: username,
        displayUsername: username,
        password: "correct horse battery staple",
        displayName: "Avatar Owner",
      }),
    });
    assert.equal(registration.status, 201);
    const cookie = registration.headers.get("set-cookie");
    assert.ok(cookie);
    const user = await db.userPresentation.findUniqueOrThrow({ where: { username } });
    userId = user.userId;
    const image = await sharp({
      create: { width: 48, height: 32, channels: 3, background: "#123456" },
    })
      .png()
      .toBuffer();
    const upload = await fetch(`${base}/api/v1/me/avatar/upload`, {
      method: "POST",
      headers: { cookie, "content-type": "image/png", origin: config.WEB_ORIGIN },
      body: image,
    });
    assert.equal(upload.status, 201);
    const { mediaId } = (await upload.json()) as { mediaId: string };
    const profile = await fetch(`${base}/api/v1/me/profile`, { headers: { cookie } });
    assert.equal(profile.status, 200);
    const profileBody = (await profile.json()) as { presentation: { photoUrl: string } };
    assert.equal(
      profileBody.presentation.photoUrl,
      `/api/public/v1/profiles/avatar/${userId}/${mediaId}`,
    );
    const content = await fetch(`${base}${profileBody.presentation.photoUrl}`);
    assert.equal(content.status, 200);
    assert.equal(content.headers.get("content-type"), "image/webp");
    assert.equal((await sharp(Buffer.from(await content.arrayBuffer())).metadata()).format, "webp");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (userId) {
      await db.outboxEvent.deleteMany({ where: { aggregateId: userId } });
      await db.user.delete({ where: { id: userId } });
    }
  }
});
