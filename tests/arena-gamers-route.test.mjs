import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the existing Gamers route exposes the live Arena experience", async () => {
  const [router, home, gamers, gameHub, api, gamersCss] = await Promise.all([
    read("apps/web/src/app/router/HoomaRouter.tsx"),
    read("apps/web/src/home/HomePage.tsx"),
    read("packages/frontend/src/gamers/GamersPage.tsx"),
    read("packages/frontend/src/gamers/GamerGamePage.tsx"),
    read("packages/frontend/src/gamers/api.ts"),
    read("packages/frontend/src/gamers/gamers-home.css"),
  ]);

  assert.match(router, /<Route path="\/gamers" element={<GamersPage \/>} \/>/);
  assert.doesNotMatch(home, /ArenaFoundationPreview/);
  assert.match(gamers, /return initialChallengeIntent\(\) \? "GAMERS" : "SPORTING_ARENA"/);
  assert.match(gamers, /<ArenaEnrollmentPanel key=\{arenaAccountId\} \/>/);
  assert.match(gamers, /Create or sign in/);
  assert.match(gamers, /Gamers match cards/);
  assert.match(gamers, /GAMERS HISTORY/);
  assert.match(gamers, /gamersApi\.arena\(arenaNextCursor\)/);
  assert.match(gameHub, /Challenges & Match Cards/);
  assert.match(gameHub, /updateChallenge\(challenge, "accept"\)/);
  assert.match(gameHub, /EaFcMatchBridge/);
  assert.match(api, /arena:/);
  assert.match(gamers, /GAMING_MATCHES/);
  assert.match(gamers, /onClick=\{\(\) => setActiveTab\("GAMING_MATCHES"\)\}/);
  assert.match(gamers, /if \(activeTab === "SPORTING_ARENA"\) return;/);
  assert.match(gamersCss, /grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
});
