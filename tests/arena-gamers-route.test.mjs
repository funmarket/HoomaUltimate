import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the existing Gamers route exposes the live Arena experience", async () => {
  const [router, home, gamers, gameHub, api, arena, enrollment, card] = await Promise.all([
    read("apps/web/src/app/router/HoomaRouter.tsx"),
    read("apps/web/src/home/HomePage.tsx"),
    read("packages/frontend/src/gamers/GamersPage.tsx"),
    read("packages/frontend/src/gamers/GamerGamePage.tsx"),
    read("packages/frontend/src/gamers/api.ts"),
    read("packages/frontend/src/arena/SportingArenaPage.tsx"),
    read("packages/frontend/src/arena/ArenaEnrollmentPanel.tsx"),
    read("packages/frontend/src/gamers/GamerMatchCard.tsx"),
  ]);

  assert.match(router, /<Route path="\/gamers" element={<GamersRoute \/>} \/>/);
  assert.doesNotMatch(home, /ArenaFoundationPreview/);
  assert.match(
    router,
    /<GamersPage me=\{me\} accountLoading=\{loading\} accountError=\{error\} \/>/,
  );
  assert.match(gamers, /legacy \|\| initialChallengeIntent\(\)/);
  assert.match(gamers, /<LegacyGamersPage key=\{account.me\?\.id\}/);
  assert.match(arena, /"Gladiators", "Challengers", "Arena", "Champions Board"/);
  assert.match(arena, /<GladiatorEnrollment key=\{me.id\} active=\{gladiators\}/);
  assert.match(arena, /HOOMA Arena<\/span>[\s\S]*Sports Venues<\/span>[\s\S]*HOOMA Stream<\/span>/);
  assert.doesNotMatch(arena, /meOptional|fetch\(/);
  assert.match(arena, /authenticationHref\(`\/gamers\?section=\$\{sectionSlugs\.Gladiators\}`\)/);
  assert.match(arena, /Challengers: "challengers"/);
  assert.match(arena, /"Champions Board": "champions-board"/);
  assert.match(arena, /window\.history\.pushState/);
  assert.match(arena, /window\.addEventListener\("popstate", syncSection\)/);
  assert.match(arena, /href="\/gamers\?view=gaming"/);
  assert.doesNotMatch(arena, /createGamersApi|gamersApi\./);
  assert.match(enrollment, /<details className="sporting-enrollment-sports">/);
  assert.match(card, /export function SportingChallengeCard/);
  assert.equal(card.match(/<MatchVersusCard/g)?.length, 2);
  assert.match(gamers, /Gamers match cards/);
  assert.match(gamers, /GAMERS HISTORY/);
  assert.match(gamers, /gamersApi\.arena\(arenaNextCursor\)/);
  assert.match(gameHub, /Challenges & Match Cards/);
  assert.match(gameHub, /updateChallenge\(challenge, "accept"\)/);
  assert.match(gameHub, /EaFcMatchBridge/);
  assert.match(api, /arena:/);
  assert.match(gamers, /GAMING_MATCHES/);
  assert.match(gamers, /onClick=\{\(\) => setActiveTab\("GAMING_MATCHES"\)\}/);
});
