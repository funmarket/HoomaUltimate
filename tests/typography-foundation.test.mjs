import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

function cssBlocks(css) {
  const uncommented = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...uncommented.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1].trim(),
    body: match[2],
  }));
}

test("canonical typography tokens are rem with the approved scale values and exported as @hooma/ui/typography.css", async () => {
  const [pkgRaw, typography, main] = await Promise.all([
    read("packages/ui/package.json"),
    read("packages/ui/src/typography.css"),
    read("apps/web/src/main.tsx"),
  ]);
  const pkg = JSON.parse(pkgRaw);
  assert.equal(pkg.exports["./typography.css"], "./src/typography.css");
  assert.match(main, /import\s+"@hooma\/ui\/typography\.css"/);

  for (const [token, value] of [
    ["--hooma-ui-page-title", "1.5rem"],
    ["--hooma-ui-section-title", "1.25rem"],
    ["--hooma-ui-card-title", "1.0625rem"],
    ["--hooma-ui-body", "1rem"],
    ["--hooma-ui-meta", "0.875rem"],
    ["--hooma-ui-eyebrow", "0.75rem"],
    ["--hooma-ui-readable-min", "0.75rem"],
  ]) {
    assert.match(
      typography,
      new RegExp(`${token}:\\s*${value.replace(".", "\\.")};`),
      `Expected ${token}: ${value} in packages/ui/src/typography.css`,
    );
  }

  assert.match(typography, /--font-display:\s*"Saira Semi Condensed"/);
  assert.match(typography, /--font-ui:\s*"Source Sans 3"/);
  assert.match(typography, /html\[lang="ar"\][\s\S]*--font-ui:\s*"Noto Sans Arabic"/);
  assert.match(typography, /html\[lang="ar"\][\s\S]*letter-spacing:\s*0/);
  assert.match(typography, /html\[lang="ar"\][\s\S]*line-height:\s*1\.(6|65|7)/);
});

test("html has no px font-size and includes the iPhone Safari Dynamic Type opt-in", async () => {
  const [typography, styles, theme] = await Promise.all([
    read("packages/ui/src/typography.css"),
    read("apps/web/src/styles.css"),
    read("apps/web/src/theme.css"),
  ]);

  for (const [name, css] of [
    ["packages/ui/src/typography.css", typography],
    ["apps/web/src/styles.css", styles],
    ["apps/web/src/theme.css", theme],
  ]) {
    for (const block of cssBlocks(css)) {
      const selectors = block.selector.split(",").map((part) => part.trim());
      if (selectors.includes("html")) {
        assert.doesNotMatch(
          block.body,
          /font-size:\s*\d+(?:\.\d+)?px/,
          `${name} must not lock html to a px font-size`,
        );
      }
    }
  }

  assert.match(
    typography,
    /@supports\s*\(\s*font:\s*-apple-system-body\s*\)\s*and\s*\(\s*-webkit-touch-callout:\s*none\s*\)\s*\{\s*html\s*\{[^}]*font:\s*-apple-system-body;/s,
  );
});

test("form controls inherit the font and text inputs are at least max(1rem, 16px)", async () => {
  const typography = await read("packages/ui/src/typography.css");

  assert.match(typography, /input,\s*select,\s*textarea,\s*button\s*\{[^}]*font:\s*inherit;/s);
  assert.match(typography, /font-size:\s*max\(1rem,\s*16px\);/);
});

test("Source Sans 3 and Noto Sans Arabic (4 weights) are locally bundled and Google Fonts link is removed", async () => {
  const [webPkgRaw, main, html] = await Promise.all([
    read("apps/web/package.json"),
    read("apps/web/src/main.tsx"),
    read("apps/web/index.html"),
  ]);
  const webPkg = JSON.parse(webPkgRaw);
  assert.ok(webPkg.dependencies["@fontsource/source-sans-3"]);
  assert.ok(webPkg.dependencies["@fontsource/noto-sans-arabic"]);

  for (const weight of ["400", "500", "600", "700"]) {
    assert.match(main, new RegExp(`@fontsource/source-sans-3/${weight}\\.css`));
    assert.match(main, new RegExp(`@fontsource/noto-sans-arabic/${weight}\\.css`));
  }

  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
});

test("legacy --type-* tokens are deleted and shell, account menu, notifications, Login and Settings use canonical tokens", async () => {
  const [theme, styles, account, bottomNav, profile, gateway] = await Promise.all([
    read("apps/web/src/theme.css"),
    read("apps/web/src/styles.css"),
    read("apps/web/src/account/account.css"),
    read("packages/ui/src/navigation/bottom-nav.css"),
    read("apps/web/src/profile/profile.css"),
    read("packages/ui/src/home/HomeGatewayGrid.tsx"),
  ]);

  for (const [name, content] of [
    ["apps/web/src/theme.css", theme],
    ["apps/web/src/styles.css", styles],
    ["apps/web/src/account/account.css", account],
    ["packages/ui/src/navigation/bottom-nav.css", bottomNav],
    ["apps/web/src/profile/profile.css", profile],
    ["packages/ui/src/home/HomeGatewayGrid.tsx", gateway],
  ]) {
    assert.doesNotMatch(content, /--type-/, `${name} must not reference deleted --type-* tokens`);
  }

  const settingsHeading = account.match(/\.hooma-settings-panel h2\s*\{([^}]*)\}/s)?.[1] ?? "";
  assert.match(settingsHeading, /var\(--hooma-ui-page-title\)/);
  assert.doesNotMatch(settingsHeading, /Georgia|30px/);

  const authInput = styles.match(/\.auth-card input\s*\{([^}]*)\}/s)?.[1] ?? "";
  assert.match(
    authInput,
    /min-height:\s*(?:48px|var\(--hooma-ui-control-min-height\)|var\(--hooma-ui-touch-target\))/,
  );
  assert.doesNotMatch(authInput, /font-size:\s*14px/);

  assert.doesNotMatch(bottomNav, /font-size:\s*11px/);
  assert.doesNotMatch(account, /font-size:\s*11px/);
});
