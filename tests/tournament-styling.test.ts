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
