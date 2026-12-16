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


test("Tournament feature entry loads shared match-card and form styles lazily", () => {
  const entry = readFileSync(
    new URL("../packages/frontend/src/entries/tournaments.ts", import.meta.url),
    "utf8",
  );
  assert.match(entry, /import "\.\.\/teams\/team-match-card\.css";/);
  assert.match(entry, /import "\.\.\/teams\/team-tabs\.css";/);
  assert.match(entry, /import "\.\.\/teams\/team-media\.css";/);
  assert.match(entry, /import "\.\.\/forms\/hooma-form\.css";/);
  assert.doesNotMatch(entry, /teams\/(?:teams|team-offers)\.css/);
  const teams = readFileSync(
    new URL("../packages/frontend/src/teams/teams.css", import.meta.url),
    "utf8",
  );
  assert.match(teams, /@import "\.\/team-match-card\.css";/);
  assert.match(teams, /@import "\.\/team-tabs\.css";/);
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
  assert.equal((entries.match(/state=\{\{ returnTo, returnState: \{ tab: "teams" \} \}\}/g) ?? []).length, 2);
});
