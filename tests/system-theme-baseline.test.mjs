import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const themeCss = new URL("../apps/web/src/theme.css", import.meta.url);
const themeRuntime = new URL("../apps/web/src/settings/theme.ts", import.meta.url);
const indexHtml = new URL("../apps/web/index.html", import.meta.url);

test("System dark remains the default and Settings does not redefine it", async () => {
  const [css, runtime, html] = await Promise.all([
    readFile(themeCss, "utf8"),
    readFile(themeRuntime, "utf8"),
    readFile(indexHtml, "utf8"),
  ]);

  assert.match(runtime, /window\.hoomaAppearance\?\.current/);
  assert.match(html, /<script src="\/hooma-appearance\.js"><\/script>/);
  assert.match(css, /:root\s*\{[\s\S]*--app-bg:\s*#070808/);
  assert.match(css, /:root\[data-appearance="system"\]\[data-theme="dark"\]/);
  assert.doesNotMatch(css, /:root\[data-appearance="dark"\]/);
});

test("System dark uses a true black application background", async () => {
  const css = await readFile(themeCss, "utf8");
  assert.match(
    css,
    /:root\[data-appearance="system"\]\[data-theme="dark"\][\s\S]*--app-bg:\s*#000000/,
  );
  const bootstrap = await readFile(
    new URL("../apps/web/public/hooma-appearance.js", import.meta.url),
    "utf8",
  );
  assert.match(bootstrap, /value: "system"[^}]*canvas: "#000000"/);
  assert.match(bootstrap, /setProperty\("--hooma-palette-canvas", choice.canvas\)/);
  assert.match(css, /body\s*\{[^}]*background:\s*var\(--hooma-palette-canvas\)/);
});

test("canonical typography scale matches the approved readable sizes", async () => {
  const css = await readFile(themeCss, "utf8");
  assert.match(css, /--type-title:\s*24px/);
  assert.match(css, /--type-section:\s*22px/);
  assert.match(css, /--type-card:\s*16px/);
  assert.match(css, /--type-body:\s*14px/);
  assert.match(css, /--type-subtitle:\s*14px/);
  assert.match(css, /--type-caption:\s*12px/);
  assert.match(css, /--type-nav:\s*11px/);
});

test("dark gold is bright metal instead of muted brass", async () => {
  const css = await readFile(themeCss, "utf8");
  assert.match(css, /:root\s*\{[\s\S]*--app-gold:\s*#e8c36a/);
  assert.match(css, /:root\s*\{[\s\S]*--app-text:\s*#f4f1ea/);
  assert.match(
    css,
    /:root\[data-appearance="system"\]\[data-theme="dark"\][\s\S]*--app-gold:\s*#e8c36a/,
  );
});
