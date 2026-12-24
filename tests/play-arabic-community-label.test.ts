import assert from "node:assert/strict";
import test from "node:test";
import arPlay from "../packages/ui/src/i18n/catalogs/ar/play.ts";

test("Arabic Create Game label names the community الحومة", () => {
  assert.equal(arPlay.hoomaCommunity, "الحومة");
});
