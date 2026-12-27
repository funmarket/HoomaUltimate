import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const theme = readFileSync("apps/web/src/theme.css", "utf8");
const typography = readFileSync("packages/ui/src/typography.css", "utf8");
const requestsCss = readFileSync("packages/frontend/src/requests/requests.css", "utf8");

test("canonical HOOMA UI tokens define the Requests visual foundation", () => {
  for (const token of [
    "--hooma-ui-bg: #050605;",
    "--hooma-ui-surface: #0b0c0a;",
    "--hooma-ui-outline: rgba(190, 180, 145, 0.22);",
    "--hooma-ui-accent: #aef02f;",
  ]) {
    assert.ok(theme.includes(token), `missing canonical HOOMA token: ${token}`);
  }
  for (const token of [
    "--hooma-ui-page-title: 1.5rem;",
    "--hooma-ui-section-title: 1.25rem;",
    "--hooma-ui-card-title: 1.0625rem;",
    "--hooma-ui-body: 1rem;",
    "--hooma-ui-meta: 0.875rem;",
  ]) {
    assert.ok(typography.includes(token), `missing canonical HOOMA typography token: ${token}`);
  }
});

test("Requests consumes the canonical outline without legacy gold container effects", () => {
  assert.ok(requestsCss.includes("border: 1px solid var(--hooma-ui-outline);"));
  assert.ok(requestsCss.includes("box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);"));
  assert.equal(requestsCss.includes("inset 0 0 0 1px var(--app-outline-gold)"), false);
  assert.equal(requestsCss.includes("var(--app-line)"), false);
  assert.equal(requestsCss.includes("var(--app-line-strong)"), false);
});

test("Requests primary interaction state uses remix green without filled-green buttons", () => {
  const css = readFileSync("packages/ui/src/appearance/controls.css", "utf8");
  const page = readFileSync("packages/frontend/src/requests/RequestsPage.tsx", "utf8");
  assert.match(page, /hooma-outline-control--primary requests-page__create-action/);
  assert.match(
    css,
    /\.hooma-outline-control--primary \{[^}]*--hooma-action-border: var\(--hooma-palette-accent\);/,
  );
  assert.match(css, /\.hooma-outline-control \{[^}]*background: transparent;/);
  assert.doesNotMatch(requestsCss, /\.help-action--primary/);
});

test("Requests fits all three Help tabs in one responsive mobile row", () => {
  assert.match(requestsCss, /\.help-tabs\s*\{[^}]*grid-template-columns:[^}]*1\.14fr/s);
  assert.match(requestsCss, /\.help-tabs\s*\{[^}]*gap:\s*clamp\(/s);
  assert.match(requestsCss, /\.help-tab\s*\{[^}]*padding-inline:\s*clamp\(/s);
  assert.match(requestsCss, /\.help-tab svg\s*\{[^}]*width:\s*clamp\(/s);
});

test("Requests ordinary SVG icons use Brilliant Silver with semantic exceptions", () => {
  assert.match(requestsCss, /\.requests-page svg\s*\{[^}]*color:\s*#a9b0b4;/s);
  assert.match(
    requestsCss,
    /\.help-tab\.is-active,[^\{]*\{[^}]*border-color:\s*var\(--hooma-palette-accent\)/s,
  );
  assert.match(
    requestsCss,
    /\.request-root-switch button\[aria-pressed="true"\],[^\{]*\{[^}]*color:\s*var\(--hooma-palette-text\)/s,
  );
});

test("collapsed and expanded Request cards preserve accepted text and layout roles", () => {
  assert.match(
    requestsCss,
    /\.request-card:not\(\.request-card--expanded\)\.request-card--with-image\s+\.request-card__image\s*\{[^}]*aspect-ratio:\s*4\s*\/\s*5;/s,
  );
  assert.match(
    requestsCss,
    /\.request-card__body\s*>\s*span\s*\{[^}]*color:\s*#f7f7f7;[^}]*font-size:\s*16px;/s,
  );
  assert.match(requestsCss, /\.request-card__meta\s*\{[^}]*color:\s*#b8b5ad;/s);
  assert.match(
    requestsCss,
    /\.request-card--expanded\s+\.request-card__details\s*\{[^}]*grid-row:\s*4;/s,
  );
  assert.match(
    requestsCss,
    /\.request-card-detail__facts\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:/s,
  );
});

test("Requests CSS does not include the deferred VR4 advanced-filter workflow", () => {
  assert.doesNotMatch(requestsCss, /request-filter-affordance/);
  assert.doesNotMatch(requestsCss, /request-filter-trigger__count/);
  assert.doesNotMatch(requestsCss, /request-filters__close/);
  assert.doesNotMatch(requestsCss, /request-filters__actions/);
});

test("shared Request cards keep accessible-only expansion copy visually hidden", () => {
  assert.match(requestsCss, /\.request-card \.sr-only\s*\{/);
});
