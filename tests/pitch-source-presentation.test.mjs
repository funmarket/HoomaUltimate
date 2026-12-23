import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import pitchEnglish from "../packages/ui/src/i18n/catalogs/en/pitch.ts";
import { readPitchCss } from "./helpers/read-pitch-css.ts";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Pitch discovery exposes current ownership-derived source states with honest status labels", () => {
  const page = source("packages/frontend/src/pitch/PitchPage.tsx");
  const ticket = source("packages/frontend/src/pitch/PitchTicket.tsx");

  assert.match(
    page,
    /source === "FANHUB" \? "FanHub" : t\(source === "OWNER" \? "byOwner" : "pendingShort"\)/,
  );
  assert.equal(pitchEnglish.byOwner, "By Owner");
  assert.match(page, /FanHub/);
  assert.match(page, /aria-label=\{[^;\n]*t\(source === "OWNER" \? "byOwner" : "pendingSource"\)/);
  assert.equal(pitchEnglish.pendingSource, "Source pending");
  assert.match(page, /directorySource === "OWNER"/);
  assert.match(page, /directorySource === "FANHUB"/);
  assert.match(page, /directorySource == null/);
  assert.match(
    ticket,
    /item\.directorySource !== "OWNER"\s*\? null\s*: item\.hasActiveVerifiedOwnership\s*\? t\("verifiedOwner"\)\s*: t\("unverifiedOwner"\)/,
  );
  assert.equal(pitchEnglish.unverifiedOwner, "Owner submission · not verified");
  assert.equal(pitchEnglish.verifiedOwner, "Verified owner");
  assert.match(page, /setActiveSource/);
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
  assert.match(css, /\.pitch-source-tabs/);
});

test("Pitch add flow exposes provenance choice and the required owner-review notice", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");

  assert.match(add, /useState<PlaceSubmissionOrigin>\("OWNER"\)/);
  assert.match(add, /WHO IS ADDING THIS PITCH\?/);
  assert.match(add, />\s*By Owner\s*</);
  assert.match(add, />\s*FanHub\s*</);
  assert.match(
    add,
    /Admin review required — A Pitch submitted By Owner and its ownership claim are reviewed separately\. Submitting as owner does not grant verified ownership or management access until approved\./,
  );
  assert.match(add, /place: \{ \.\.\.place, submissionOrigin \}/);
  assert.match(add, /ADD A PITCH/);
  assert.match(add, /Add a football pitch/);
  assert.doesNotMatch(add, /Suggest a football pitch|Suggest Pitch|Pitch suggested/);
});

test("Pitch submission is owned by Pitch while Places keeps its independent Spot flow", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");
  const places = source("packages/frontend/src/places/PlacesPages.tsx");
  const router = source("apps/web/src/app/router/HoomaRouter.tsx");

  assert.match(add, /createPitchApi\(transport\)/);
  assert.match(add, /createPlacesApi\(transport\)/);
  assert.match(add, /placesApi\.uploadImage\(result\.place\.id, file\)/);
  assert.doesNotMatch(
    places,
    /PitchRentalCurrency|pitchHourlyRate|isPitchSuggestion|pitchApi\.suggestPlace/,
  );
  assert.match(router, /path="\/pitch\/new"\s*element=\{\s*<RequireAccount>\s*<PitchAddPage \/>/);
  assert.match(router, /kind.*PITCH[\s\S]*Navigate[\s\S]*\/pitch\/new/);
  assert.match(
    router,
    /path="\/places\/new"\s*element=\{\s*<RequireAccount>\s*<LegacyAddPlaceRoute \/>/,
  );
});

test("Duplicate Pitch submissions keep Place ownership canonical and offer verified-owner setup", () => {
  const add = source("packages/frontend/src/pitch/PitchAddPage.tsx");

  assert.match(add, /\/places\/\$\{placeId\}\?claim=1/);
  assert.match(add, /\/pitch\/manage\?placeId=\$\{encodeURIComponent\(placeId\)\}/);
  assert.match(add, /Continue Pitch setup after ownership is verified/);
  assert.doesNotMatch(add, /\/pitch\/\$\{placeId\}\?claim=1/);
});
