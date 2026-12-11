import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("shared Pitch policy has an explicit Pitch-owned package boundary", async () => {
  const [domainRoot, domainPackage, pitchIndex, quotePolicy, lifecyclePolicy] = await Promise.all([
    read("packages/domain/src/index.ts"),
    read("packages/domain/package.json"),
    read("packages/domain/src/pitch/index.ts"),
    read("packages/domain/src/pitch/rental-quote.policy.ts"),
    read("packages/domain/src/pitch/booking-lifecycle.policy.ts"),
  ]);
  assert.doesNotMatch(domainRoot, /canConfirmPitchBooking/);
  assert.match(domainPackage, /"\.\/pitch"/);
  assert.match(pitchIndex, /rental-quote\.policy\.js/);
  assert.match(pitchIndex, /booking-lifecycle\.policy\.js/);
  assert.match(quotePolicy, /calculatePitchRentalQuote/);
  assert.match(lifecyclePolicy, /canConfirmPitchBooking/);
});
