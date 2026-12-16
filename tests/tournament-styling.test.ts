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
