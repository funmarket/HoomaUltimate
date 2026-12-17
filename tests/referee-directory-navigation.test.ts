import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("Play referee discovery links to the existing public profile route", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const directory = read("../packages/frontend/src/events/RefereeDirectory.tsx");
  const router = read("../apps/web/src/app/router/HoomaRouter.tsx");
  assert.ok(directory.includes("href={`/profile/${encodeURIComponent(referee.username)}`}"));
  assert.match(router, /path="\/profile\/:username"/);
  assert.match(directory, /referee\.displayName/);
  assert.match(directory, /referee\.photoUrl/);
  assert.doesNotMatch(directory, /referee\.(?:availability|rating|statistics)/);
});
