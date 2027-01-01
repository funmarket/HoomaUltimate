import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import pitchEnglish from "../packages/ui/src/i18n/catalogs/en/pitch.ts";
import { readPitchCss } from "./helpers/read-pitch-css.ts";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Pitch renders one approved list and passes historical origin and verification separately", () => {
  const page = source("packages/frontend/src/pitch/PitchPage.tsx");
  const ticket = source("packages/frontend/src/pitch/PitchTicket.tsx");
  assert.equal(page.match(/items\.map\(\(item\)/g)?.length, 1);
  assert.doesNotMatch(page, /activeSource|SOURCE_TABS|sourceSummary/);
  assert.match(ticket, /submissionOrigin: item\.place\.submissionOrigin/);
  assert.match(ticket, /hasActiveVerifiedOwnership: item\.hasActiveVerifiedOwnership/);
  assert.doesNotMatch(ticket, /directorySource/);
});

test("Pitch discovery uses Add a Pitch wording and keeps navigation ownership outside the page", () => {
  const page = source("packages/frontend/src/pitch/PitchPage.tsx");

  assert.match(
    page,
    /href="\/pitch\/new">\s*<span aria-hidden="true">\+<\/span>\s*\{t\("addPitch"\)\}\s*<\/a>/,
  );
  assert.equal(pitchEnglish.addPitch, "Add a Pitch");
  assert.doesNotMatch(page, /Suggest a Pitch/);
  assert.doesNotMatch(page, /Home|Play|Events|Teams|Requests|More/);
});

test("Pitch discovery body uses the approved HOOMA body shell without fake future filters", async () => {
  const page = source("packages/frontend/src/pitch/PitchPage.tsx");
  const css = await readPitchCss(
    new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url),
  );

  assert.match(page, /placementId="PITCH_TOP"/);
  assert.doesNotMatch(page, /Find your pitch|Book football pitches near you/);
  assert.doesNotMatch(page, /Field format|Surface|Date & time/);
  assert.equal(css.includes(".page-banner--pitch"), false);
  assert.doesNotMatch(css, /\.pitch-source-tabs/);
});

test("Pitch add flow exposes provenance choice and the required owner-review notice", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");

  assert.match(add, /useState<PlaceSubmissionOrigin>\("OWNER"\)/);
  assert.match(add, /title=\{t\("originQuestion"\)\}/);
  assert.equal(pitchEnglish.originQuestion, "Who is adding this pitch?");
  assert.match(add, /\["OWNER", "ownerOption", "ownerOptionDescription"\]/);
  assert.match(add, /\["FANHUB", "fanHubOption", "fanHubOptionDescription"\]/);
  assert.equal(pitchEnglish.ownerOption, "By Owner");
  assert.equal(pitchEnglish.fanHubOption, "FanHub");
  assert.match(
    add,
    /origin === "OWNER" \?\s*(?:\(\s*)?<p className="play-hint">\{t\("ownerReviewConfirmation"\)\}<\/p>/,
  );
  assert.match(
    pitchEnglish.ownerReviewConfirmation,
    /review this Pitch and its ownership claim separately\. No verified ownership or management authority is granted until approval\./,
  );
  assert.match(add, /submissionOrigin: origin/);
  assert.equal(pitchEnglish.addPitch, "Add a Pitch");
  assert.equal(pitchEnglish.addPitchHeading, "Add a football pitch");
  assert.match(add, /aria-label=\{t\("addPitchHeading"\)\}/);
  assert.doesNotMatch(add, /Suggest a football pitch|Suggest Pitch|Pitch suggested/);
});

test("Pitch submission is owned by Pitch while Places keeps its independent Spot flow", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");
  const places = source("packages/frontend/src/places/PlacesPages.tsx");
  const router = source("apps/web/src/app/router/HoomaRouter.tsx");

  assert.match(add, /createPitchApi\(transport\)/);
  assert.match(add, /createPlacesApi\(transport\)/);
  assert.match(add, /if \(result\.outcome === "CREATED"\) \{/);
  assert.doesNotMatch(add, /origin === "OWNER" && result\.outcome === "CREATED"/);
  assert.match(add, /uploadPhotos\(result\.place\.id, queue\)/);
  assert.match(add, /placesApi\.uploadImage\(placeId, photo\.file\)/);
  assert.doesNotMatch(
    places,
    /PitchRentalCurrency|pitchHourlyRate|isPitchSuggestion|pitchApi\.suggestPlace/,
  );
  assert.match(router, /path="\/pitch\/new" element={<PitchAddPage \/>}/);
  assert.match(router, /kind.*PITCH[\s\S]*Navigate[\s\S]*\/pitch\/new/);
  assert.match(router, /path="\/places\/new" element={<LegacyAddPlaceRoute \/>}/);
});

test("Duplicate Pitch submissions keep Place ownership canonical and offer verified-owner setup", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");

  assert.match(
    add,
    /approvedPitchHref\(result\.place\)\s*\?\?\s*`\/places\/\$\{encodeURIComponent\(placeId\)\}`/,
  );
  assert.match(add, /href=\{`\$\{existingHref\}\?claim=1`\}/);
  assert.match(add, /\/pitch\/manage\?placeId=\$\{encodeURIComponent\(placeId\)\}/);
  assert.match(add, /\{t\("continuePitchSetup"\)\}/);
  assert.equal(pitchEnglish.continuePitchSetup, "Continue Pitch setup after ownership is verified");
  assert.doesNotMatch(add, /\/pitch\/\$\{placeId\}\?claim=1/);
});
