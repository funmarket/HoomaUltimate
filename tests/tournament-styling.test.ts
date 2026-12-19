import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(
  new URL("../packages/frontend/src/tournaments/tournaments.css", import.meta.url),
  "utf8",
);

test("tournament styling uses theme tokens only: no hex or rgba colours", () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(css, /rgba?\(/);
});

test("tournament text never drops below the 12px reading floor", () => {
  for (const [, px] of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(Number(px) >= 12, `font-size ${px}px is below 12px`);
  }
});

test("a cold Tournament entry loads shared tabs, stadium cards, fixture links, and forms", () => {
  const entry = new URL("../packages/frontend/src/entries/tournaments.ts", import.meta.url);
  const source = readFileSync(entry, "utf8");
  const imports = [...source.matchAll(/^import "([^"]+\.css)";$/gm)].map(([, file]) => file!);
  assert.ok(!imports.includes("../teams/teams.css"), "do not load the full Teams layout");
  const entryCss = imports.map((file) => readFileSync(new URL(file, entry), "utf8")).join("\n");

  assert.match(entryCss, /\.teams-tabs\s*\{[^}]*display:\s*grid/, "shared tab layout");
  assert.match(entryCss, /\.teams-tab\s*\{[^}]*border:\s*0;/, "shared tab reset");
  assert.match(
    entryCss,
    /\.team-match-card\s*\{[^}]*url\("\/teams\/lineup-stadium\.webp"\)/,
    "shared stadium artwork",
  );
  assert.match(
    entryCss,
    /\.team-match-card__link\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;/,
    "fixture link stretches over the card",
  );
  assert.match(entryCss, /\.hooma-field\s*\{[^}]*display:\s*grid/, "shared form field layout");
});

test("Teams and Tournament load shared card and tab styles once through their entries", () => {
  for (const product of ["teams", "tournaments"]) {
    const entry = readFileSync(
      new URL(`../packages/frontend/src/entries/${product}.ts`, import.meta.url),
      "utf8",
    );
    for (const stylesheet of ["team-match-card", "team-tabs"]) {
      const importLine = `import "../teams/${stylesheet}.css";`;
      assert.equal(entry.split(importLine).length - 1, 1);
    }
  }
  const teams = readFileSync(
    new URL("../packages/frontend/src/teams/teams.css", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(teams, /@import "\.\/team-(?:match-card|tabs)\.css";/);
});

test("Tournament lineup controls have phone-sized, visible selected and focus states", () => {
  assert.match(css, /\.lineup-freeze__pick\[aria-pressed="true"\]/);
  assert.match(css, /\.lineup-freeze__pick:focus-visible/);
  assert.match(css, /@media \(max-width: 380px\)/);
});

test("Tournament entry team identities link only when a real Team exists", () => {
  const entries = readFileSync(
    new URL("../packages/frontend/src/tournaments/TournamentEntries.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(entries.includes("to={`/teams/${encodeURIComponent(entry.team.id)}`}"));
  assert.ok(entries.includes("entry.team ? ("));
  assert.match(entries, /UNAVAILABLE/);
  assert.match(entries, /View team <ArrowRight aria-hidden="true" \/>/);
  assert.match(entries, /<\/Link>[\s\S]*?<span className="tournaments-actions">/);
  assert.equal(
    (entries.match(/state=\{\{ returnTo, returnState: \{ tab: "teams" \} \}\}/g) ?? []).length,
    1,
  );
});

test("Tournament registration distinguishes loading, empty and retryable failure", () => {
  const entries = readFileSync(
    new URL("../packages/frontend/src/tournaments/TournamentEntries.tsx", import.meta.url),
    "utf8",
  );
  assert.match(entries, /managedStatus === "loading"/);
  assert.match(entries, /managedStatus === "error"/);
  assert.match(entries, /setLoadAttempt\(\(attempt\) => attempt \+ 1\)/);
  assert.match(entries, /managedStatus === "ready" && enterable.length === 0/);
  assert.match(entries, /managedStatus === "ready" && enterable.length > 0/);
});

test("Tournament team color comes from a decorative copy of its public crest", () => {
  const entries = readFileSync(
    new URL("../packages/frontend/src/tournaments/TournamentEntries.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    entries,
    /entry\.team\?\.badgeUrl \? \(\s*<img[^>]*className="tournaments-entry-crest-wash"[^>]*src=\{entry\.team\.badgeUrl\}[^>]*alt=""[^>]*aria-hidden="true"/,
  );
  assert.match(css, /\.tournaments-entry-crest-wash \{[^}]*pointer-events: none/);
});

test("Tournament cards keep compact cues and dark crest artwork independent of page appearance", () => {
  const [page, card, entries] = ["TournamentsPage", "TournamentCard", "TournamentEntries"].map(
    (file) =>
      readFileSync(
        new URL(`../packages/frontend/src/tournaments/${file}.tsx`, import.meta.url),
        "utf8",
      ),
  );
  assert.match(page!, /hooma-touch-action--metallic tournaments-intro__create/);
  assert.match(card!, /hooma-touch-action--cue tournament-card__open/);
  assert.match(entries!, /hooma-touch-action--cue tournaments-entry-view/);
  assert.doesNotMatch(page! + card! + entries!, /hooma-outline-control--matchday/);
  assert.match(css, /\.tournaments-entries > li \{[^}]*background: var\(--hooma-artwork-base\)/);
  assert.match(
    css,
    /\.tournaments-entries > li:has\(> \.tournaments-entry-crest-wash:not\(\[hidden\]\)\)::after/,
  );
});
