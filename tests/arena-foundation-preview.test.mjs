import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Arena foundation contains the approved hierarchy and remains unregistered", async () => {
  const [preview, css, barrel, router, home] = await Promise.all([
    read("packages/frontend/src/gamers/ArenaFoundationPreview.tsx"),
    read("packages/frontend/src/gamers/arena-foundation-preview.css"),
    read("packages/frontend/src/index.ts"),
    read("apps/web/src/app/router/HoomaRouter.tsx"),
    read("apps/web/src/home/HomePage.tsx"),
  ]);

  for (const label of [
    "GLADIATORS",
    "CHALLENGERS",
    "ARENA",
    "CHAMPIONS BOARD",
    "HOOMA ARENA",
    "SPORTS VENUES",
    "HOOMA STREAM",
    "HOOMA CHAMPIONS",
    "RISING STARS",
    "NEW TALENTS",
  ]) {
    assert.ok(preview.includes(label), `missing ${label}`);
  }

  assert.match(preview, /Deliberately not exported by the frontend package or router/);
  assert.doesNotMatch(barrel, /ArenaFoundationPreview/);
  assert.doesNotMatch(router, /ArenaFoundationPreview/);
  assert.doesNotMatch(home, /ArenaFoundationPreview/);
  assert.match(css, /var\(--app-positive/);
  assert.match(css, /var\(--hooma-palette-surface\)/);
  assert.match(css, /@media \(max-width: 390px\)/);
});
