import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import pitchEnglish from "../packages/ui/src/i18n/catalogs/en/pitch.ts";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Pitch discovery stays consumer-first without ownership onboarding", () => {
  const pitch = source("packages/frontend/src/pitch/PitchPage.tsx");

  assert.match(pitch, /placementId="PITCH_TOP"/);
  assert.doesNotMatch(pitch, /Find your pitch/);
  assert.doesNotMatch(pitch, /List a pitch|Verify Place ownership|PitchCapabilityOnboarding/);
  assert.doesNotMatch(pitch, /href="\/pitch\/manage"/);
});

test("Pitch detail separates venue ownership from viewer-specific verified-owner actions", async () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");

  assert.match(detail, /placesApi\.claimOwnership\(claimPlaceId/);
  assert.match(detail, /\{t\("ownPitch"\)\}/);
  assert.equal(pitchEnglish.ownPitch, "Own this pitch?");
  assert.match(detail, /placesApi\s*\.ownershipStatus\(placeId\)/);
  assert.match(detail, /currentItem\.hasActiveVerifiedOwnership/);
  assert.match(detail, /claimRequested && !pitch\.hasActiveVerifiedOwnership/);
  assert.doesNotMatch(detail, /placesApi\s*\.manage\(placeId\)/);
  assert.match(detail, /status\.verified/);
  assert.match(detail, /\{t\("managePitchTitle"\)\}/);
  assert.equal(pitchEnglish.managePitchTitle, "Manage Pitch");
  assert.match(detail, /\/pitch\/manage\?placeId=/);
  assert.match(detail, /sheet === "more"/);
});

test("Pitch management is contextual and does not contain a second ownership system", () => {
  const manage = source("packages/frontend/src/pitch/PitchManagePage.tsx");
  const onboarding = source("packages/frontend/src/pitch/PitchCapabilityOnboarding.tsx");

  assert.match(manage, /new URLSearchParams\(window\.location\.search\)\.get\("placeId"\)/);
  assert.match(manage, /api\.manage\(placeId\)/);
  assert.doesNotMatch(manage, /createPlacesApi|claimOwnership|ownershipStatus/);
  assert.match(manage, /<PitchCapabilityOnboarding/);
  assert.match(manage, /management=\{management\}/);
  assert.doesNotMatch(onboarding, /claimOwnership|Verify Place ownership|STEP 1|STEP 2/);
  assert.match(onboarding, /management\.verifiedOwnership/);
  assert.match(onboarding, /api\.submitRevision\(management\.place\.id/);
});

test("Duplicate owner Pitch intent uses canonical Place claim and Pitch setup entry points", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");

  assert.match(
    add,
    /approvedPitchHref\(result\.place\)\s*\?\?\s*`\/places\/\$\{encodeURIComponent\(placeId\)\}`/,
  );
  assert.match(add, /href=\{`\$\{existingHref\}\?claim=1`\}/);
  assert.match(add, /\/pitch\/manage\?placeId=\$\{encodeURIComponent\(placeId\)\}/);
  assert.match(detail, /new URLSearchParams\(window\.location\.search\)\.get\("claim"\) === "1"/);
  assert.doesNotMatch(add, /\/pitch\/\$\{placeId\}\?claim=1/);
});
