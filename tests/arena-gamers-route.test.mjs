import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the existing Gamers route exposes the live Arena experience", async () => {
  const [router, home, gamers, gameHub, api] = await Promise.all([
    read("apps/web/src/app/router/HoomaRouter.tsx"),
    read("apps/web/src/home/HomePage.tsx"),
    read("packages/frontend/src/gamers/GamersPage.tsx"),
    read("packages/frontend/src/gamers/GamerGamePage.tsx"),
    read("packages/frontend/src/gamers/api.ts"),
  ]);

  assert.match(router, /<Route path="\/gamers" element={<GamersPage \/>} \/>/);
  assert.doesNotMatch(home, /ArenaFoundationPreview/);
  assert.match(gamers, /onClick=\{\(\) => setActiveTab\("ARENA"\)\}/);
  assert.match(gamers, /Accepted matches across HOOMA/);
  assert.match(gamers, /gamersApi\.arena\(arenaNextCursor\)/);
  assert.match(gameHub, /Challenges & Match Cards/);
  assert.match(gameHub, /updateChallenge\(challenge, "accept"\)/);
  assert.match(gameHub, /EaFcMatchBridge/);
  assert.match(api, /arena:/);
});
