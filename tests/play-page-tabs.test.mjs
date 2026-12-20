import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Play presents Games, Players, Requests, and Mine as sibling local views", async () => {
  const [page, router, directory] = await Promise.all([
    read("packages/frontend/src/events/PlayPage.tsx"),
    read("apps/web/src/app/router/HoomaRouter.tsx"),
    read("packages/frontend/src/events/RefereeDirectory.tsx"),
  ]);

  assert.match(page, /type PlayView = "games" \| "players" \| "requests" \| "mine";/);
  assert.match(page, /useState<PlayView>\("games"\)/);
  assert.match(
    page,
    /className="play-view-tabs play-view-tabs--four"[\s\S]*role="tablist"[\s\S]*aria-label=\{t\("sections"\)\}/,
  );
  assert.match(page, />\s*\{t\("games"\)\}\s*<\/button>/);
  assert.match(page, />\s*\{t\("players"\)\}\s*<\/button>/);
  assert.match(page, />\s*Requests\s*<\/button>/);
  assert.match(page, />\s*\{t\("mine"\)\}\s*<\/button>/);
  assert.match(page, /aria-selected=\{activeView === "games"\}/);
  assert.match(page, /aria-selected=\{activeView === "players"\}/);
  assert.match(page, /aria-selected=\{activeView === "requests"\}/);
  assert.match(page, /aria-selected=\{activeView === "mine"\}/);
  assert.match(
    page,
    /\{activeView === "games" \? \(\s*<div className="hooma-lane--content">\s*<section className="play-section" aria-labelledby="open-matches-title">/s,
  );
  assert.match(
    page,
    /\{activeView === "players" && peopleView === "players" \? \(\s*<div className="hooma-lane--content">\s*<section className="play-section" aria-labelledby="players-looking-title">/s,
  );
  assert.match(
    page,
    /\{activeView === "requests" \? \(\s*<div className="hooma-lane--content">\s*<PlayRequestsPane \/>\s*<\/div>\s*\) : null\}/,
  );
  assert.match(
    page,
    /\{activeView === "mine" \? \(\s*<div className="hooma-lane--content">\s*<section className="play-section play-mine" aria-labelledby="mine-title">/s,
  );
  assert.match(page, /aria-pressed=\{peopleView === "players"\}/);
  assert.match(page, /aria-pressed=\{peopleView === "referees"\}/);
  assert.match(
    page,
    /\{activeView === "players" \? \(\s*<div className="play-people">[\s\S]*?\{peopleView === "referees" \? \(\s*<RefereeDirectory\s+ownUsername=\{me\?\.id === accountId \? me\?\.presentation\.username : undefined\}\s*\/>\s*\) : null\}/,
  );
  assert.match(directory, /href=\{`\/profile\/\$\{encodeURIComponent\(referee\.username\)\}`\}/);
  assert.match(
    directory,
    /\{referee\.username === ownUsername \? \(\s*<a[^>]*href="\/referee\/center\/desk"\s*>[\s\S]*?<\/a>\s*\) : \(\s*<a[^>]*href=\{refereeHireHref\(referee\.username\)\}/,
  );
  assert.doesNotMatch(page, /hidden=\{activeView/);
  assert.match(router, /path="\/play" element=\{<PlayRoute \/>\}/);
  assert.doesNotMatch(router, /path="\/play\/(?:games|players|requests|mine|open-matches)"/);
});

test("Play keeps four section tabs aligned in one row on phones", async () => {
  const [playCss, playerListingCss] = await Promise.all([
    read("packages/frontend/src/events/play.css"),
    read("packages/frontend/src/events/play-player-listing.css"),
  ]);

  assert.match(
    playCss,
    /\.play-view-tabs--four\s*\{\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/,
  );
  assert.match(
    playCss,
    /@media \(max-width:\s*620px\)\s*\{\s*\.play-view-tabs--four\s*\{\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);\s*\}\s*\.play-page \.play-view-tabs--four \.play-view-tab\s*\{[^}]*min-height:\s*48px;[^}]*padding-inline:\s*2px;/,
  );
  assert.match(
    playCss,
    /\.play-view-tabs--three\s*\{\s*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);/,
  );

  assert.match(playCss, /\.play-view-tabs\s*\{[^}]*border-radius:\s*999px;/);
  assert.doesNotMatch(playerListingCss, /\.play-view-tabs[^{}]*\{/);
});

test("Play detail and Open Matches use the authenticated Play API authority", async () => {
  const [detailPage, eventApi, playApi, rideDestinationFields] = await Promise.all([
    read("packages/frontend/src/events/EventDetailPage.tsx"),
    read("packages/frontend/src/events/api.ts"),
    read("packages/frontend/src/events/play-api.ts"),
    read("packages/frontend/src/rides/RideEventSelect.tsx"),
  ]);

  const reload = detailPage
    .split("async function reloadEvent()")[1]
    ?.split("async function reloadParticipation()")[0];
  assert.ok(reload);
  assert.match(
    reload,
    /const next = await eventApi\.publicDetail\(eventId\);\s*if \(request === eventRequest\.current\) setEvent\(next\);\s*return;/,
  );
  assert.match(
    reload,
    /reason\.status !== 404\) \{[\s\S]*?return;[\s\S]*?await playApi\.matchDetail\(eventId\);\s*if \(request === eventRequest\.current\) setEvent\(next\);/,
  );
  assert.match(detailPage, /reason instanceof HoomaApiError && reason\.status === 401/);
  assert.doesNotMatch(eventApi, /publicPlay/);
  assert.match(playApi, /openMatches: \(query: OpenPlayMatchQuery = \{\}\)/);
  assert.match(playApi, /\/api\/v1\/play\/open-matches/);
  assert.match(playApi, /cursor/);
  assert.match(playApi, /matchDetail: \(eventId: string\)/);
  assert.match(playApi, /\/api\/v1\/play\/matches\/\$\{encodeURIComponent\(eventId\)\}/);
  assert.match(
    rideDestinationFields,
    /Promise\.all\(\[playApi\.openMatches\(\), eventApi\.publicWatch\(\)\]\)/,
  );
  assert.doesNotMatch(rideDestinationFields, /eventApi\.publicPlay/);
});

test("PLAY_TOP is only managed artwork while Create match and section tabs remain independent", async () => {
  const page = await read("packages/frontend/src/events/PlayPage.tsx");
  assert.ok(page.includes('placementId="PLAY_TOP"'));
  assert.ok(page.includes('className="page-banner--play"'));
  assert.equal(page.includes("fallback={"), false);
  assert.equal(page.includes("<h1>PLAY</h1>"), false);
  const banner = page.indexOf("<PageBanner");
  const action = page.indexOf('t("createMatch")');
  const tabs = page.indexOf('className="play-view-tabs play-view-tabs--four"');
  assert.ok(banner >= 0 && action > banner && tabs > action);
  assert.match(page, /href="\/events\/new"/);
  assert.equal(page.includes("<PlayHero"), false);
});
