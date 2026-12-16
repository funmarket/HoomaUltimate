import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Web auth exposes Telegram-backed password recovery without a plaintext temporary password", async () => {
  const [authApp, frontendApi, english] = await Promise.all([
    read("apps/web/src/auth/AuthApp.tsx"),
    read("packages/frontend/src/api.ts"),
    read("packages/ui/src/i18n/catalogs/en/profile.ts"),
  ]);

  assert.match(authApp, /t\("forgotPassword"\)/);
  assert.match(english, /forgotPassword:\s*"Forgot password\?"/);
  assert.match(authApp, /t\("sendRecoveryCode"\)/);
  assert.match(english, /sendRecoveryCode:\s*"Send recovery code"/);
  assert.match(english, /linked Telegram account/);
  assert.match(authApp, /t\("recoveryNotificationHelp"\)/);
  assert.match(authApp, /t\("recoveryNotificationSent"\)/);
  // The code is opened from a HOOMA notification in Telegram; it is not itself "sent" to Telegram.
  assert.match(
    english,
    /notification[\s\S]*Open it there to view your short-lived\s+recovery code/,
  );
  assert.match(
    english,
    /sent a notification there\. Open it in Telegram to view your one-time recovery code/,
  );
  assert.doesNotMatch(english, /sent a one-time recovery code/);
  assert.match(authApp, /autoComplete="one-time-code"/);
  assert.match(authApp, /t\("resetPassword"\)/);
  assert.match(english, /resetPassword:\s*"Reset password"/);
  assert.doesNotMatch(authApp + english, /temporary password/i);
  assert.match(frontendApi, /requestPasswordRecovery/);
  assert.match(frontendApi, /confirmPasswordRecovery/);
});
