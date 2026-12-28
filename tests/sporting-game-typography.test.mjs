import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Play games use the approved sporting title and distinct attendance text roles", () => {
  const css = read("packages/frontend/src/events/play.css");
  const card = read("packages/ui/src/play/PickupMatchCard.tsx");
  assert.match(css, /\.pickup-match-card-top strong\s*\{[^}]*Saira Semi Condensed/);
  assert.match(
    css,
    /\.pickup-match-card-meta__count\s*\{[^}]*font-size: var\(--hooma-ui-card-title\)/,
  );
  assert.match(css, /\.pickup-match-card-meta__capacity\s*\{[^}]*hooma-palette-text/);
  assert.match(card, /props\.goingCount == null \? null/);
  assert.doesNotMatch(card, /style=\{\{ fontSize: "16px" \}\}/);
});

test("Teams Games typography is scoped and match scores remain separate from status", () => {
  const css = read("packages/frontend/src/teams/teams.css");
  const page = read("packages/frontend/src/teams/TeamsPage.tsx");
  const detail = read("packages/frontend/src/teams/TeamGamePage.tsx");
  assert.match(page, /className="teams-flat teams-games" aria-label="Team games"/);
  assert.match(
    css,
    /\.teams-games \.team-match-card__vs\s*\{[^}]*font-size: var\(--hooma-ui-page-title\)/,
  );
  assert.match(detail, /data-sporting-status=\{sporting.status\}/);
  assert.match(detail, /<strong>\s*\{sporting.score.home\} : \{sporting.score.away\}\s*<\/strong>/);
  assert.match(detail, /REVIEW: "gameScoreReview"/);
  assert.match(
    read("packages/ui/src/i18n/catalogs/en/teams.ts"),
    /gameScoreReview: "Full time · Provisional"/,
  );
});
