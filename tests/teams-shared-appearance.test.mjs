import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const style = (file) =>
  readFileSync(new URL(`../packages/frontend/src/teams/${file}.css`, import.meta.url), "utf8");

test("Teams and Coach controls use one palette without theme-specific selectors", () => {
  for (const file of [
    "teams",
    "coach-control-room",
    "TeamLineupPitch",
    "team-offers",
    "team-media",
    "team-match-card",
    "team-tabs",
  ]) {
    assert.doesNotMatch(style(file), /\[data-(?:theme|appearance)|--hooma-paper-/);
  }
  assert.match(style("teams"), /\.teams-page,*\s*[\s\S]*--teams-text: var\(--hooma-palette-text\)/);
  assert.match(style("teams"), /\.teams-discover-tools\s*\{[^}]*var\(--teams-accent\)/);
  assert.match(
    style("teams"),
    /\.team-discovery-actions a\.primary,\s*\.team-offer-card__actions \.primary\s*\{[^}]*border-color: var\(--hooma-palette-accent\)/,
  );
  assert.match(
    style("team-match-card"),
    /\.team-match-card__actions \.primary\s*\{[^}]*border-color: var\(--hooma-palette-accent\)/,
  );
});

test("lineup labels keep stable on-artwork ink while lineup controls use the theme", () => {
  const css = style("TeamLineupPitch");
  assert.match(css, /\.team-lineup-nameplate small\s*\{[^}]*color: var\(--hooma-on-artwork\)/);
  assert.match(
    css,
    /\.team-lineup-manager \.format-chip\.active\s*\{[^}]*color: var\(--hooma-palette-text\)/,
  );
  assert.match(
    css,
    /\.team-lineup-manager \.format-chip\.active\s*\{[^}]*text-decoration: underline/,
  );
});

test("Team profile buttons keep palette ink readable on banner artwork", () => {
  assert.match(
    style("teams"),
    /\.team-profile-hero \.team-profile-action\s*\{[^}]*color: var\(--hooma-on-artwork\)/,
  );
});
