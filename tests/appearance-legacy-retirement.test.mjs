import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const source = (name) => new URL(`../${name}`, import.meta.url);

test("HOOMA has no legacy Light stylesheet or standalone Light import", () => {
  assert.equal(existsSync(source("apps/web/src/light-mode.css")), false);
  assert.doesNotMatch(readFileSync(source("apps/web/src/main.tsx"), "utf8"), /light-mode\.css/);
  assert.match(readFileSync(source("apps/web/src/main.tsx"), "utf8"), /@hooma\/ui\/palettes\.css/);
});

test("shared field colors and focus are independent of the active theme selector", () => {
  const css = readFileSync(source("packages/ui/src/appearance/controls.css"), "utf8");
  assert.doesNotMatch(css, /\[data-(?:theme|appearance)/);
  assert.match(css, /background: var\(--hooma-field-fill\)/);
  assert.match(css, /outline: 2px solid var\(--hooma-palette-focus\)/);
});

test("HOOMA Now renders Home and community feed cards from shared palette roles", () => {
  const css = readFileSync(source("packages/frontend/src/discovery/hooma-now.css"), "utf8");
  assert.doesNotMatch(css, /\[data-(?:theme|appearance)|--hooma-paper-/);
  assert.match(css, /\.hooma-now\s*\{[^}]*background: var\(--hooma-palette-surface\)/);
  assert.match(css, /\.hooma-now-card\s*\{[^}]*background: var\(--hooma-palette-raised\)/);
  assert.match(css, /\.hooma-now__state--error button\s*\{[^}]*background: transparent/);
});

test("Athletes directory and member controls share palette values with the rest of HOOMA", () => {
  for (const file of ["athletes", "athletes-calendar", "active-athletes"]) {
    const css = readFileSync(source(`packages/frontend/src/athletes/${file}.css`), "utf8");
    assert.doesNotMatch(css, /\[data-(?:theme|appearance)|--hooma-paper-/);
  }
  const css = readFileSync(source("packages/frontend/src/athletes/athletes.css"), "utf8");
  assert.match(css, /--athletes-surface: var\(--hooma-palette-surface\)/);
  assert.match(
    css,
    /\.athletes-view-tab\.is-active\s*\{[^}]*border-color: var\(--hooma-palette-accent\)/,
  );
  assert.match(css, /\.athletes-inline-form input\s*\{[^}]*background: var\(--hooma-field-fill\)/);
});

test("the HOOMA directory, community forms and member views do not fork their styles for Light", () => {
  for (const file of [
    "communities",
    "community-media",
    "community-membership",
    "hooma-page-semantic",
  ]) {
    const css = readFileSync(source(`packages/frontend/src/communities/${file}.css`), "utf8");
    assert.doesNotMatch(css, /\[data-(?:theme|appearance)|--hooma-paper-/);
  }
  const css = readFileSync(source("packages/frontend/src/communities/communities.css"), "utf8");
  assert.match(css, /--hooma-panel: var\(--hooma-palette-surface\)/);
  assert.match(
    css,
    /\.hooma-hq-hero\)\[style\][^{]*\{[^}]*--hooma-hero-ink: var\(--hooma-on-artwork\)/,
  );
});

test("shell navigation, menus and ordinary shared surfaces do not override Light", () => {
  for (const file of [
    "apps/web/src/account/account.css",
    "apps/web/src/styles.css",
    "packages/ui/src/navigation/bottom-nav.css",
  ]) {
    assert.doesNotMatch(readFileSync(source(file), "utf8"), /\[data-(?:theme|appearance)/);
  }
});

test("Request selection and Gamer challenge controls paint a complete color pair", () => {
  const requests = readFileSync(source("packages/frontend/src/requests/requests.css"), "utf8");
  const state =
    requests.match(/\.request-root-switch button\[aria-pressed="true"\][^{]*\{([^}]+)\}/)?.[1] ??
    "";
  assert.match(state, /background: color-mix\(in srgb, var\(--hooma-palette-accent\)/);
  assert.match(state, /color: var\(--hooma-palette-text\)/);
  assert.match(state, /text-decoration: underline/);
  const gamers = readFileSync(source("packages/frontend/src/gamers/gamers.css"), "utf8");
  const control = gamers.match(/\.gamers-page \.gamer-challenge-button\s*\{([^}]+)\}/)?.[1] ?? "";
  assert.match(control, /background: var\(--hooma-palette-surface\)/);
  assert.match(control, /color: var\(--hooma-palette-text\)/);
  assert.match(gamers, /\.gamer-challenge-button::after\s*\{[^}]*color: currentColor/);
});
