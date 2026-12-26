import assert from "node:assert/strict";
import test from "node:test";
import { nameSize, oneLineSize } from "../packages/frontend/src/rides/driver-card/licence-print";

test("a driver's name fills its line, and a long one gets smaller instead of breaking a word", () => {
  assert.equal(nameSize("Sami"), 32);
  const single = nameSize("CryptoTemplar");
  assert.ok(single >= 19 && single < 32, "one long word shrinks to stay whole");
  const long = nameSize("Mohamed Amine Ben Abdallah Trabelsi");
  assert.ok(long >= 12 && long <= 21, "a long name prints on two smaller lines");
  assert.ok(nameSize("محمد الأمين") > 19);
});

test("a plate stays on one line inside its frame", () => {
  assert.equal(oneLineSize("AB 12", 118, 22), 22);
  assert.ok(oneLineSize("241 TUNIS 7788", 118, 22) < 22);
});
