import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
// Declared minimum for a tap target on a phone (AGENTS.md 0A; requirements.md 3.0/3.3).
const MIN_TARGET_PX = 44;

// The declared size of one rule's property, in px. Null when the rule or property is absent.
function declaredPx(css, selector, property) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rule = css.match(new RegExp(`(^|\\n)${escaped}\\s*\\{([^}]*)\\}`, "m"));
  if (!rule) return null;
  const value = rule[2].match(new RegExp(`(?:^|;|\\n)\\s*${property}:\\s*([^;]+);`));
  if (!value) return null;
  const px = value[1].trim().match(/^(\d+(?:\.\d+)?)px$/);
  return px ? Number(px[1]) : value[1].trim();
}

test("shared chrome controls declare a 44 px or larger tap target on phones", async () => {
  const [theme, controls, bottomNav, account] = await Promise.all([
    read("apps/web/src/theme.css"),
    read("packages/ui/src/appearance/controls.css"),
    read("packages/ui/src/navigation/bottom-nav.css"),
    read("apps/web/src/account/account.css"),
  ]);

  // Outline buttons and links use the shared touch token, so the token itself must meet the minimum.
  assert.ok(
    (declaredPx(theme, ":root", "--hooma-ui-touch-target") ?? 0) >= MIN_TARGET_PX,
    "--hooma-ui-touch-target must be at least 44px",
  );
  assert.match(
    controls,
    /\.hooma-outline-control \{[^}]*min-block-size:\s*var\(--hooma-ui-touch-target\)/s,
    "outline controls must take their minimum height from the touch token",
  );

  // Bottom navigation items (Home, Play, Watch, HOOMA, Athletes).
  assert.ok(
    (declaredPx(bottomNav, ".hooma-bottom-nav__item", "min-height") ?? 0) >= MIN_TARGET_PX,
    "bottom navigation items must be at least 44px tall",
  );

  // Header controls: the home wordmark link, the notifications bell.
  assert.ok(
    (declaredPx(account, ".hooma-wordmark", "min-height") ?? 0) >= MIN_TARGET_PX,
    "the HOOMA home link must be at least 44px tall",
  );
  assert.equal(declaredPx(account, ".hooma-notification-trigger", "width"), 44);
  assert.equal(declaredPx(account, ".hooma-notification-trigger", "height"), 44);
});
