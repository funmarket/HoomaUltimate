import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import test from "node:test";

const PUBLIC = new URL("../apps/web/public/", import.meta.url);

/** These load on the first screens of every visit, so a heavy export slows the whole app. */
test("card pictures stay light enough for a phone", () => {
  const cards = readdirSync(new URL("community-now/", PUBLIC));
  assert.ok(cards.length > 0);
  for (const file of cards) {
    const size = statSync(new URL(`community-now/${file}`, PUBLIC)).size;
    assert.ok(size <= 300_000, `${file} is ${size} bytes`);
  }
});
