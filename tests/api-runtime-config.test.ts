import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";

function productionEnvironment(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://user:pass@example.test:5432/hooma",
    REDIS_URL: "redis://redis.example.test:6379",
    WEB_ORIGIN: "https://hooma.example.test",
    TELEGRAM_ORIGIN: "https://hooma.example.test",
    TELEGRAM_BOT_TOKEN: "test-bot-token",
    OBJECT_STORAGE_ENDPOINT: "https://storage.example.test",
    OBJECT_STORAGE_REGION: "auto",
    OBJECT_STORAGE_BUCKET: "hooma-test",
    OBJECT_STORAGE_ACCESS_KEY_ID: "access-key",
    OBJECT_STORAGE_SECRET_ACCESS_KEY: "secret-key",
    MEDIA_STORAGE_SCOPE: "production",
    ...overrides,
  };
}

test("production API config requires an explicit HTTPS canonical Web origin", () => {
  const environment = productionEnvironment();
  delete environment.WEB_ORIGIN;

  assert.throws(
    () => loadApiConfig(environment),
    /WEB_ORIGIN must be an explicit HTTPS origin in production/,
  );
});

test("production Telegram origin must be the canonical Web origin", () => {
  assert.throws(
    () =>
      loadApiConfig(
        productionEnvironment({
          TELEGRAM_ORIGIN: "https://telegram.example.test",
        }),
      ),
    /TELEGRAM_ORIGIN must match WEB_ORIGIN/,
  );
});

test("Telegram menu configuration is opt-in and requires a bot token", () => {
  const defaultConfig = loadApiConfig({ DATABASE_URL: "postgresql://local" });
  assert.equal(defaultConfig.TELEGRAM_CONFIGURE_MENU, false);

  assert.throws(
    () =>
      loadApiConfig({
        DATABASE_URL: "postgresql://local",
        TELEGRAM_CONFIGURE_MENU: "true",
      }),
    /TELEGRAM_CONFIGURE_MENU requires TELEGRAM_BOT_TOKEN/,
  );

  const ownerConfig = loadApiConfig({
    DATABASE_URL: "postgresql://local",
    TELEGRAM_BOT_TOKEN: "test-bot-token",
    TELEGRAM_CONFIGURE_MENU: "true",
  });
  assert.equal(ownerConfig.TELEGRAM_CONFIGURE_MENU, true);
});

test("Ride location configuration defaults to the OpenStreetMap geocoder and can target a compatible host", () => {
  const config = loadApiConfig({
    DATABASE_URL: "postgresql://local",
    RIDE_NOMINATIM_BASE_URL: "https://nominatim.example.test",
  });

  assert.equal(config.RIDE_NOMINATIM_BASE_URL, "https://nominatim.example.test");
  assert.equal(
    loadApiConfig({ DATABASE_URL: "postgresql://local" }).RIDE_NOMINATIM_BASE_URL,
    "https://nominatim.openstreetmap.org",
  );
});

test("openrouteservice is allowed in production and excludes the local gateway", () => {
  const key = "test-key-0123456789";
  const hosted = loadApiConfig(productionEnvironment({ OPENROUTESERVICE_API_KEY: ` ${key}\n` }));
  assert.equal(hosted.OPENROUTESERVICE_API_KEY, key);
  assert.throws(
    () =>
      loadApiConfig({
        DATABASE_URL: "postgresql://local",
        OPENROUTESERVICE_API_KEY: key,
        HOOMA_OSRM_GATEWAY_URL: "http://127.0.0.1:18952",
        HOOMA_OSRM_TOKEN: "local_test_credential_for_public_fixtures",
      }),
    /one routing provider/,
  );
});

test("local OSRM gateway is opt-in, paired, loopback-only and rejected in production", () => {
  const token = "local_test_credential_for_public_fixtures";
  const disabled = loadApiConfig({ DATABASE_URL: "postgresql://local" });
  assert.equal(disabled.HOOMA_OSRM_GATEWAY_URL, undefined);
  assert.equal(disabled.HOOMA_OSRM_TOKEN, undefined);

  const local = loadApiConfig({
    DATABASE_URL: "postgresql://local",
    HOOMA_OSRM_GATEWAY_URL: "http://127.0.0.1:18952",
    HOOMA_OSRM_TOKEN: token,
  });
  assert.equal(local.HOOMA_OSRM_GATEWAY_URL, "http://127.0.0.1:18952");

  assert.throws(
    () =>
      loadApiConfig({
        DATABASE_URL: "postgresql://local",
        HOOMA_OSRM_GATEWAY_URL: "http://127.0.0.1:18952",
      }),
    /must be configured together/,
  );
  assert.throws(
    () =>
      loadApiConfig({
        DATABASE_URL: "postgresql://local",
        HOOMA_OSRM_GATEWAY_URL: "http://routing.internal:18952",
        HOOMA_OSRM_TOKEN: token,
      }),
    /local loopback endpoint/,
  );
  assert.throws(
    () =>
      loadApiConfig(
        productionEnvironment({
          HOOMA_OSRM_GATEWAY_URL: "http://127.0.0.1:18952",
          HOOMA_OSRM_TOKEN: token,
        }),
      ),
    /local-only/,
  );
});
