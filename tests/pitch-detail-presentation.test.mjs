import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import pitchEnglish from "../packages/ui/src/i18n/catalogs/en/pitch.ts";
import { readPitchCss } from "./helpers/read-pitch-css.ts";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Pitch discovery keeps navigation outside the page body and exposes only Add a Pitch", () => {
  const page = source("packages/frontend/src/pitch/PitchPage.tsx");

  assert.match(page, /href="\/pitch\/new"/);
  assert.match(page, /placementId="PITCH_TOP"/);
  assert.doesNotMatch(page, /<h1>PITCHES<\/h1>/);
  assert.match(
    page,
    /href="\/pitch\/new">\s*<span aria-hidden="true">\+<\/span>\s*\{t\("addPitch"\)\}\s*<\/a>/,
  );
  assert.equal(pitchEnglish.addPitch, "Add a Pitch");
  assert.doesNotMatch(page, /aria-label=(?:"Pitch sections"|\{t\("sections"\)\})/);
  assert.doesNotMatch(page, /className="pitch-actions"/);
});

test("Pitch detail keeps the unified contact card above media and About below it", () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");

  assert.match(detail, /<PlaceGallery place=\{place\} \/>/);
  const contact = detail.indexOf('className="pitch-contact-card"');
  const gallery = detail.indexOf("<PlaceGallery");
  const about = detail.indexOf('className="pitch-detail-about"');
  assert.ok(contact >= 0 && contact < gallery && gallery < about);
  assert.match(
    detail,
    /<h2 id="pitch-address-heading">\s*<PinIcon[^>]*\/>\s*\{t\("address"\)\}\s*<\/h2>/,
  );
  assert.equal(pitchEnglish.address, "Address");
  assert.match(detail, />HOOMA:<\/strong>/);
  assert.match(detail, /className="pitch-contact-card__phone"/);
  assert.match(
    detail,
    /<h2 id="pitch-about-heading">\s*<InfoIcon\s*\/>\s*\{t\("about"\)\}\s*<\/h2>/,
  );
  assert.equal(pitchEnglish.about, "About");
  assert.match(detail, /<bdi>\{place\.houma \|\| t\("viewMap"\)\}<\/bdi>/);
  assert.equal(pitchEnglish.viewMap, "View on map");
  // The public price comes only from field pricing, never the legacy venue-wide rate.
  assert.match(
    detail,
    /formatPitchHourlyRate\(startingRate\.amountMinor, startingRate\.currency\)/,
  );
  assert.doesNotMatch(detail, /currentItem\.hourlyRateMinor/);
  assert.match(detail, /href=\{`\/pitch\/manage\?placeId=/);
  assert.doesNotMatch(detail, /pitch-detail-card/);
});

test("Pitch detail keeps Pitch-only navigation and ownership actions", () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");

  assert.match(detail, /<nav className="pitch-actions" aria-label=\{t\("sections"\)\}>/);
  assert.equal(pitchEnglish.sections, "Pitch sections");
  assert.match(detail, /Own this pitch\?/);
  assert.match(detail, /CLAIM THIS PITCH/);
  assert.match(detail, /!hasActiveVerifiedOwnership/);
  assert.doesNotMatch(detail, /Back to Watch|Upcoming Watch events|WatchTicket|CulturalEventCard/);
});

test("Pitch detail uses Add a Pitch wording and dark outlined primary actions", async () => {
  const detail = source("packages/frontend/src/pitch/PitchDetailPage.tsx");
  const [pitchCss, detailCss] = await Promise.all([
    readPitchCss(new URL("../packages/frontend/src/pitch/pitch.css", import.meta.url)),
    readPitchCss(new URL("../packages/frontend/src/pitch/pitch-detail.css", import.meta.url)),
  ]);
  const css = `${pitchCss}\n${detailCss}`;

  assert.match(detail, /href="\/pitch\/new"[^>]*>\s*\{t\("addPitch"\)\}/);
  assert.equal(pitchEnglish.addPitch, "Add a Pitch");
  assert.doesNotMatch(detail, />\s*Suggest a Pitch\s*</);
  assert.match(css, /\.pitch-action--primary[\s\S]*?background:\s*#0b0c0a/);
  assert.match(css, /\.pitch-contact-card__phone[\s\S]*?border:\s*2px solid var\(--app-positive\)/);
});
