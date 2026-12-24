import assert from "node:assert/strict";
import test from "node:test";
import { sign } from "@tma.js/init-data-node";
import { loadApiConfig, type ApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for interface language tests");

const telegramBotToken = "interface-language-integration-token";
const config: ApiConfig = {
  ...loadApiConfig({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: databaseUrl,
    WEB_ORIGIN: "http://localhost:5173",
    TELEGRAM_ORIGIN: "http://localhost:5174",
    TELEGRAM_BOT_TOKEN: telegramBotToken,
  }),
  TELEGRAM_INIT_DATA_MAX_AGE_SECONDS: 0,
};
const db = getDatabaseClient();

test("the account's interface language is saved by Identity for Web and Telegram, and only explicitly", async () => {
  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const telegramId = 803441977;
  try {
    // Telegram says Italian; that is a hint only and is never stored as the account's choice.
    const telegram = `tma ${sign(
      {
        user: { id: telegramId, first_name: "Lang", username: "lang_member", language_code: "it" },
      },
      telegramBotToken,
      new Date(),
    )}`;
    const headers = { authorization: telegram, origin: config.TELEGRAM_ORIGIN };
    const created = await fetch(`${base}/api/public/v1/auth/telegram/account`, {
      method: "POST",
      headers,
    });
    assert.equal(created.status, 201);
    const me = async () =>
      (await (await fetch(`${base}/api/v1/me`, { headers })).json()) as {
        id: string;
        interfaceLanguage: string | null;
      };
    assert.equal((await me()).interfaceLanguage, null);

    const save = (body: unknown, extra: HeadersInit = headers) =>
      fetch(`${base}/api/v1/me/interface-language`, {
        method: "PUT",
        headers: { ...extra, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const saved = await save({ language: "ar" });
    assert.equal(saved.status, 200);
    assert.equal(saved.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await saved.json(), { language: "ar" });
    assert.equal((await me()).interfaceLanguage, "ar");
    const session = (await (
      await fetch(`${base}/api/public/v1/auth/session`, { headers })
    ).json()) as { interfaceLanguage: string };
    assert.equal(session.interfaceLanguage, "ar");

    assert.equal((await save({ language: "pt" })).status, 400);
    assert.equal((await save({ language: "fr", timeZone: "UTC" })).status, 400);
    assert.equal((await save({ language: "fr" }, { origin: config.WEB_ORIGIN })).status, 401);
    assert.equal((await me()).interfaceLanguage, "ar");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    const identity = await db.telegramIdentity.findUnique({
      where: { telegramUserId: BigInt(telegramId) },
    });
    if (identity) await db.user.delete({ where: { id: identity.userId } });
  }
});
